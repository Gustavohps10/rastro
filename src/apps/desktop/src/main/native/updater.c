#define WIN32_LEAN_AND_MEAN
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif

#include <windows.h>
#include <commctrl.h>
#include <shellapi.h>
#include <tlhelp32.h>

#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <wchar.h>

#ifdef _MSC_VER
#pragma comment(lib, "comctl32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")
#pragma comment(lib, "shell32.lib")
#endif

/* Control identifiers */
enum {
    IDC_STATIC_ICON = 101,
    IDC_STATIC_TITLE = 102,
    IDC_STATIC_STATUS = 103,
    IDC_PROGRESS_BAR = 104
};

/* Custom window messages */
enum {
    WM_APP_PROGRESS = WM_APP + 1,
    WM_APP_FINISHED = WM_APP + 2,
    WM_APP_ERROR = WM_APP + 3
};

/* Timing and retry constants */
enum {
    UPDATER_PATH_CAP = 4096,
    MAIN_PID_TIMEOUT_MS = 30000,
    CHILD_WAIT_TIMEOUT_MS = 20000,
    POLL_INTERVAL_MS = 200,
    FILE_COPY_MAX_RETRIES = 15,
    FILE_COPY_RETRY_DELAY_MS = 300
};

typedef struct UpdaterConfig {
    DWORD mainPid;
    wchar_t targetDir[UPDATER_PATH_CAP];
    wchar_t extractDir[UPDATER_PATH_CAP];
    wchar_t exePath[UPDATER_PATH_CAP];
    wchar_t zipPath[UPDATER_PATH_CAP];
} UpdaterConfig;

typedef struct UpdaterUi {
    CRITICAL_SECTION lock;
    bool lockInitialized;
    HWND hWnd;
    HWND hIconCtrl;
    HWND hTitleCtrl;
    HWND hStatusCtrl;
    HWND hProgressCtrl;
    HFONT hFontTitle;
    HFONT hFontStatus;
    HBRUSH hBgBrush;
    int progressPercent;
    wchar_t statusText[256];
    wchar_t errorText[1024];
    volatile LONG copyInProgress;
} UpdaterUi;

typedef struct FileEntry {
    wchar_t* srcPath;
    wchar_t* dstPath;
    uint64_t sizeBytes;
    bool isDirectory;
} FileEntry;

typedef struct FileList {
    FileEntry* items;
    size_t count;
    size_t capacity;
    size_t fileCount;
    uint64_t totalBytes;
} FileList;

static UpdaterUi g_ui = {0};

/* -------------------------------------------------------------------------- */
/* String & Path Helpers                                                      */
/* -------------------------------------------------------------------------- */

static void copy_wide_str(wchar_t* dst, size_t dstCap, const wchar_t* src) {
    if (!dst || dstCap == 0) {
        return;
    }

    if (!src) {
        dst[0] = L'\0';
        return;
    }

    wcsncpy(dst, src, dstCap - 1);
    dst[dstCap - 1] = L'\0';
}

static wchar_t* dup_wide_str(const wchar_t* src) {
    if (!src) {
        return NULL;
    }

    size_t len = wcslen(src);
    wchar_t* copy = (wchar_t*)calloc(len + 1, sizeof(wchar_t));
    if (!copy) {
        return NULL;
    }

    wmemcpy(copy, src, len + 1);
    return copy;
}

static wchar_t* join_path(const wchar_t* baseDir, const wchar_t* childName) {
    size_t baseLen = wcslen(baseDir);
    size_t childLen = wcslen(childName);
    bool needsSlash = baseLen > 0 && baseDir[baseLen - 1] != L'\\' && baseDir[baseLen - 1] != L'/';
    size_t totalLen = baseLen + (needsSlash ? 1 : 0) + childLen + 1;

    wchar_t* result = (wchar_t*)calloc(totalLen, sizeof(wchar_t));
    if (!result) {
        return NULL;
    }

    wmemcpy(result, baseDir, baseLen);
    size_t pos = baseLen;

    if (needsSlash) {
        result[pos++] = L'\\';
    }

    wmemcpy(result + pos, childName, childLen + 1);
    return result;
}

static void strip_trailing_slashes(wchar_t* path) {
    size_t len = wcslen(path);
    while (len > 3 && (path[len - 1] == L'\\' || path[len - 1] == L'/')) {
        path[--len] = L'\0';
    }
}

static void format_win32_error(DWORD errorCode, wchar_t* outBuffer, size_t outCap) {
    LPWSTR sysMsg = NULL;
    DWORD flags = FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS;
    DWORD chars = FormatMessageW(flags, NULL, errorCode, 0, (LPWSTR)&sysMsg, 0, NULL);

    if (chars > 0 && sysMsg) {
        while (chars > 0 && (sysMsg[chars - 1] == L'\r' || sysMsg[chars - 1] == L'\n')) {
            sysMsg[--chars] = L'\0';
        }

        _snwprintf(outBuffer, outCap - 1, L"%ls (código %lu)", sysMsg, (unsigned long)errorCode);
        outBuffer[outCap - 1] = L'\0';
        LocalFree(sysMsg);
        return;
    }

    _snwprintf(outBuffer, outCap - 1, L"Erro do sistema (código %lu)", (unsigned long)errorCode);
    outBuffer[outCap - 1] = L'\0';
}

/* -------------------------------------------------------------------------- */
/* Thread-Safe UI Updates                                                     */
/* -------------------------------------------------------------------------- */

static void ui_set_progress(int percent, const wchar_t* status) {
    if (percent < 0) {
        percent = 0;
    }

    if (percent > 100) {
        percent = 100;
    }

    EnterCriticalSection(&g_ui.lock);
    g_ui.progressPercent = percent;
    copy_wide_str(g_ui.statusText, sizeof(g_ui.statusText) / sizeof(wchar_t), status);
    LeaveCriticalSection(&g_ui.lock);

    if (g_ui.hWnd) {
        PostMessageW(g_ui.hWnd, WM_APP_PROGRESS, 0, 0);
    }
}

static void ui_report_error(const wchar_t* message) {
    EnterCriticalSection(&g_ui.lock);
    copy_wide_str(g_ui.errorText, sizeof(g_ui.errorText) / sizeof(wchar_t), message);
    LeaveCriticalSection(&g_ui.lock);

    if (g_ui.hWnd) {
        PostMessageW(g_ui.hWnd, WM_APP_ERROR, 0, 0);
    }
}

/* -------------------------------------------------------------------------- */
/* Dynamic File Inventory                                                     */
/* -------------------------------------------------------------------------- */

static void file_list_init(FileList* list) {
    memset(list, 0, sizeof(*list));
}

static void file_list_free(FileList* list) {
    for (size_t i = 0; i < list->count; ++i) {
        free(list->items[i].srcPath);
        free(list->items[i].dstPath);
    }

    free(list->items);
    memset(list, 0, sizeof(*list));
}

static bool file_list_push(FileList* list, const wchar_t* srcPath, const wchar_t* dstPath, uint64_t sizeBytes, bool isDirectory) {
    if (list->count >= list->capacity) {
        size_t nextCapacity = list->capacity == 0 ? 128 : list->capacity * 2;
        FileEntry* nextItems = (FileEntry*)realloc(list->items, nextCapacity * sizeof(FileEntry));
        if (!nextItems) {
            return false;
        }

        list->items = nextItems;
        list->capacity = nextCapacity;
    }

    wchar_t* srcDup = dup_wide_str(srcPath);
    wchar_t* dstDup = dup_wide_str(dstPath);
    if (!srcDup || !dstDup) {
        free(srcDup);
        free(dstDup);
        return false;
    }

    FileEntry* entry = &list->items[list->count++];
    entry->srcPath = srcDup;
    entry->dstPath = dstDup;
    entry->sizeBytes = sizeBytes;
    entry->isDirectory = isDirectory;

    if (!isDirectory) {
        list->fileCount++;
        list->totalBytes += sizeBytes;
    }

    return true;
}

static bool file_list_collect_recursive(FileList* list, const wchar_t* srcDir, const wchar_t* dstDir) {
    wchar_t* pattern = join_path(srcDir, L"*");
    if (!pattern) {
        return false;
    }

    WIN32_FIND_DATAW findData;
    HANDLE hFind = FindFirstFileW(pattern, &findData);
    free(pattern);

    if (hFind == INVALID_HANDLE_VALUE) {
        DWORD err = GetLastError();
        return err == ERROR_FILE_NOT_FOUND;
    }

    bool ok = true;

    do {
        if (wcscmp(findData.cFileName, L".") == 0 || wcscmp(findData.cFileName, L"..") == 0) {
            continue;
        }

        wchar_t* childSrc = join_path(srcDir, findData.cFileName);
        wchar_t* childDst = join_path(dstDir, findData.cFileName);
        if (!childSrc || !childDst) {
            free(childSrc);
            free(childDst);
            ok = false;
            break;
        }

        bool isDir = (findData.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0;
        uint64_t sizeBytes = isDir
            ? 0
            : (((uint64_t)findData.nFileSizeHigh << 32) | (uint64_t)findData.nFileSizeLow);

        if (!file_list_push(list, childSrc, childDst, sizeBytes, isDir)) {
            free(childSrc);
            free(childDst);
            ok = false;
            break;
        }

        if (isDir) {
            ok = file_list_collect_recursive(list, childSrc, childDst);
        }

        free(childSrc);
        free(childDst);
    } while (ok && FindNextFileW(hFind, &findData));

    FindClose(hFind);
    return ok;
}

/* -------------------------------------------------------------------------- */
/* Process Termination Verification                                           */
/* -------------------------------------------------------------------------- */

static bool wait_for_main_pid(DWORD mainPid) {
    if (mainPid == 0) {
        return true;
    }

    HANDLE hProcess = OpenProcess(SYNCHRONIZE, FALSE, mainPid);
    if (!hProcess) {
        return true;
    }

    DWORD elapsed = 0;
    bool exited = false;

    while (elapsed < MAIN_PID_TIMEOUT_MS) {
        DWORD waitResult = WaitForSingleObject(hProcess, POLL_INTERVAL_MS);
        if (waitResult == WAIT_OBJECT_0) {
            exited = true;
            break;
        }

        if (waitResult != WAIT_TIMEOUT) {
            break;
        }

        elapsed += POLL_INTERVAL_MS;
        int pct = 2 + (int)((elapsed * 8) / MAIN_PID_TIMEOUT_MS);
        ui_set_progress(pct, L"Aguardando encerramento do Rastro...");
    }

    CloseHandle(hProcess);
    return exited;
}

static bool path_is_inside_directory(const wchar_t* filePath, const wchar_t* dirWithSlash, size_t dirLen) {
    size_t fileLen = wcslen(filePath);
    if (fileLen <= dirLen) {
        return false;
    }

    return _wcsnicmp(filePath, dirWithSlash, dirLen) == 0;
}

static bool find_running_process_in_dir(const wchar_t* dirWithSlash, size_t dirLen, wchar_t* outExeName, size_t outExeCap) {
    HANDLE hSnapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (hSnapshot == INVALID_HANDLE_VALUE) {
        return false;
    }

    DWORD selfPid = GetCurrentProcessId();
    PROCESSENTRY32W entry = {0};
    entry.dwSize = sizeof(entry);

    bool found = false;

    if (Process32FirstW(hSnapshot, &entry)) {
        do {
            if (entry.th32ProcessID == 0 || entry.th32ProcessID == 4 || entry.th32ProcessID == selfPid) {
                continue;
            }

            HANDLE hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, entry.th32ProcessID);
            if (!hProc) {
                continue;
            }

            wchar_t imagePath[UPDATER_PATH_CAP] = {0};
            DWORD imageLen = UPDATER_PATH_CAP;

            if (QueryFullProcessImageNameW(hProc, 0, imagePath, &imageLen)) {
                if (path_is_inside_directory(imagePath, dirWithSlash, dirLen)) {
                    copy_wide_str(outExeName, outExeCap, entry.szExeFile);
                    found = true;
                }
            }

            CloseHandle(hProc);
        } while (!found && Process32NextW(hSnapshot, &entry));
    }

    CloseHandle(hSnapshot);
    return found;
}

static bool wait_for_target_processes(const UpdaterConfig* config) {
    ui_set_progress(2, L"Aguardando encerramento do Rastro...");

    if (!wait_for_main_pid(config->mainPid)) {
        ui_report_error(L"O Rastro não encerrou dentro do tempo esperado. Feche o aplicativo manualmente e tente atualizar novamente.");
        return false;
    }

    wchar_t dirPrefix[UPDATER_PATH_CAP] = {0};
    _snwprintf(dirPrefix, UPDATER_PATH_CAP - 1, L"%ls\\", config->targetDir);
    dirPrefix[UPDATER_PATH_CAP - 1] = L'\0';
    size_t dirPrefixLen = wcslen(dirPrefix);

    DWORD elapsed = 0;
    wchar_t blockingExe[MAX_PATH] = {0};

    while (find_running_process_in_dir(dirPrefix, dirPrefixLen, blockingExe, MAX_PATH)) {
        if (elapsed >= CHILD_WAIT_TIMEOUT_MS) {
            wchar_t msg[512] = {0};
            _snwprintf(
                msg,
                511,
                L"O processo \"%ls\" ainda está em execução na pasta do Rastro. Feche-o e tente novamente.",
                blockingExe
            );
            msg[511] = L'\0';
            ui_report_error(msg);
            return false;
        }

        int pct = 10 + (int)((elapsed * 5) / CHILD_WAIT_TIMEOUT_MS);
        ui_set_progress(pct, L"Finalizando processos em segundo plano...");
        Sleep(POLL_INTERVAL_MS);
        elapsed += POLL_INTERVAL_MS;
    }

    return true;
}

/* -------------------------------------------------------------------------- */
/* File Installation & Cleanup                                                */
/* -------------------------------------------------------------------------- */

static bool is_retryable_copy_error(DWORD errorCode) {
    return errorCode == ERROR_SHARING_VIOLATION ||
           errorCode == ERROR_LOCK_VIOLATION ||
           errorCode == ERROR_ACCESS_DENIED;
}

static bool copy_file_with_retry(const wchar_t* srcPath, const wchar_t* dstPath, DWORD* outLastError) {
    for (int attempt = 0; attempt < FILE_COPY_MAX_RETRIES; ++attempt) {
        DWORD attrs = GetFileAttributesW(dstPath);
        if (attrs != INVALID_FILE_ATTRIBUTES && (attrs & FILE_ATTRIBUTE_READONLY) != 0) {
            SetFileAttributesW(dstPath, FILE_ATTRIBUTE_NORMAL);
        }

        if (CopyFileW(srcPath, dstPath, FALSE)) {
            return true;
        }

        DWORD err = GetLastError();
        if (outLastError) {
            *outLastError = err;
        }

        if (!is_retryable_copy_error(err)) {
            return false;
        }

        Sleep(FILE_COPY_RETRY_DELAY_MS);
    }

    return false;
}

static bool ensure_directory_exists(const wchar_t* dirPath, DWORD* outLastError) {
    if (CreateDirectoryW(dirPath, NULL)) {
        return true;
    }

    DWORD err = GetLastError();
    if (err == ERROR_ALREADY_EXISTS) {
        return true;
    }

    if (outLastError) {
        *outLastError = err;
    }

    return false;
}

static bool install_collected_files(const FileList* list) {
    InterlockedExchange(&g_ui.copyInProgress, 1);

    for (size_t i = 0; i < list->count; ++i) {
        if (!list->items[i].isDirectory) {
            continue;
        }

        DWORD err = 0;
        if (!ensure_directory_exists(list->items[i].dstPath, &err)) {
            wchar_t errDetail[256] = {0};
            wchar_t msg[1024] = {0};
            format_win32_error(err, errDetail, 256);
            _snwprintf(
                msg,
                1023,
                L"Não foi possível criar a pasta:\n%ls\n\nMotivo: %ls",
                list->items[i].dstPath,
                errDetail
            );
            msg[1023] = L'\0';
            InterlockedExchange(&g_ui.copyInProgress, 0);
            ui_report_error(msg);
            return false;
        }
    }

    uint64_t copiedBytes = 0;
    size_t copiedFiles = 0;
    int lastReportedPercent = 25;

    ui_set_progress(25, L"Instalando nova versão...");

    for (size_t i = 0; i < list->count; ++i) {
        const FileEntry* entry = &list->items[i];
        if (entry->isDirectory) {
            continue;
        }

        DWORD err = 0;
        if (!copy_file_with_retry(entry->srcPath, entry->dstPath, &err)) {
            wchar_t errDetail[256] = {0};
            wchar_t msg[1024] = {0};
            format_win32_error(err, errDetail, 256);
            _snwprintf(
                msg,
                1023,
                L"Falha ao atualizar o arquivo:\n%ls\n\nMotivo: %ls",
                entry->dstPath,
                errDetail
            );
            msg[1023] = L'\0';
            InterlockedExchange(&g_ui.copyInProgress, 0);
            ui_report_error(msg);
            return false;
        }

        copiedBytes += entry->sizeBytes;
        copiedFiles++;

        int pct = 25;
        if (list->totalBytes > 0) {
            pct = 25 + (int)((copiedBytes * 65) / list->totalBytes);
        } else if (list->fileCount > 0) {
            pct = 25 + (int)((copiedFiles * 65) / list->fileCount);
        }

        if (pct > lastReportedPercent || copiedFiles == list->fileCount || (copiedFiles % 15) == 0) {
            lastReportedPercent = pct;
            wchar_t status[256] = {0};
            _snwprintf(
                status,
                255,
                L"Instalando arquivos (%zu de %zu)...",
                copiedFiles,
                list->fileCount
            );
            status[255] = L'\0';
            ui_set_progress(pct, status);
        }
    }

    InterlockedExchange(&g_ui.copyInProgress, 0);
    return true;
}

static void remove_directory_recursive(const wchar_t* dirPath) {
    wchar_t* pattern = join_path(dirPath, L"*");
    if (!pattern) {
        return;
    }

    WIN32_FIND_DATAW findData;
    HANDLE hFind = FindFirstFileW(pattern, &findData);
    free(pattern);

    if (hFind != INVALID_HANDLE_VALUE) {
        do {
            if (wcscmp(findData.cFileName, L".") == 0 || wcscmp(findData.cFileName, L"..") == 0) {
                continue;
            }

            wchar_t* childPath = join_path(dirPath, findData.cFileName);
            if (!childPath) {
                continue;
            }

            if ((findData.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) != 0) {
                remove_directory_recursive(childPath);
            } else {
                SetFileAttributesW(childPath, FILE_ATTRIBUTE_NORMAL);
                DeleteFileW(childPath);
            }

            free(childPath);
        } while (FindNextFileW(hFind, &findData));

        FindClose(hFind);
    }

    SetFileAttributesW(dirPath, FILE_ATTRIBUTE_NORMAL);
    RemoveDirectoryW(dirPath);
}

static void cleanup_temp_artifacts(const UpdaterConfig* config) {
    ui_set_progress(92, L"Limpando arquivos temporários...");
    remove_directory_recursive(config->extractDir);

    if (config->zipPath[0] != L'\0') {
        SetFileAttributesW(config->zipPath, FILE_ATTRIBUTE_NORMAL);
        DeleteFileW(config->zipPath);
    }
}

static bool relaunch_application(const UpdaterConfig* config) {
    ui_set_progress(97, L"Reiniciando Rastro...");

    STARTUPINFOW si = {0};
    si.cb = sizeof(si);
    PROCESS_INFORMATION pi = {0};

    if (!CreateProcessW(
            config->exePath,
            NULL,
            NULL,
            NULL,
            FALSE,
            0,
            NULL,
            config->targetDir,
            &si,
            &pi)) {
        DWORD err = GetLastError();
        wchar_t errDetail[256] = {0};
        wchar_t msg[1024] = {0};
        format_win32_error(err, errDetail, 256);
        _snwprintf(
            msg,
            1023,
            L"A atualização foi aplicada, mas não foi possível reiniciar o Rastro:\n%ls\n\nMotivo: %ls",
            config->exePath,
            errDetail
        );
        msg[1023] = L'\0';
        ui_report_error(msg);
        return false;
    }

    CloseHandle(pi.hProcess);
    CloseHandle(pi.hThread);

    ui_set_progress(100, L"Concluído!");
    if (g_ui.hWnd) {
        PostMessageW(g_ui.hWnd, WM_APP_FINISHED, 0, 0);
    }

    return true;
}

/* -------------------------------------------------------------------------- */
/* Worker Thread                                                              */
/* -------------------------------------------------------------------------- */

static DWORD WINAPI update_worker_thread(LPVOID lpParam) {
    const UpdaterConfig* config = (const UpdaterConfig*)lpParam;

    if (!wait_for_target_processes(config)) {
        return 1;
    }

    ui_set_progress(16, L"Preparando lista de arquivos...");

    FileList list;
    file_list_init(&list);

    if (!file_list_collect_recursive(&list, config->extractDir, config->targetDir)) {
        file_list_free(&list);
        ui_report_error(L"Não foi possível listar os arquivos extraídos da atualização.");
        return 1;
    }

    if (list.fileCount == 0) {
        file_list_free(&list);
        ui_report_error(L"O pacote de atualização extraído está vazio.");
        return 1;
    }

    ui_set_progress(24, L"Preparando instalação...");

    if (!install_collected_files(&list)) {
        file_list_free(&list);
        return 1;
    }

    file_list_free(&list);
    cleanup_temp_artifacts(config);

    if (!relaunch_application(config)) {
        return 1;
    }

    return 0;
}

/* -------------------------------------------------------------------------- */
/* Win32 Window & Entry Points                                                */
/* -------------------------------------------------------------------------- */

static void create_ui_controls(HWND hWnd, HINSTANCE hInstance) {
    g_ui.hBgBrush = CreateSolidBrush(RGB(248, 249, 250));

    g_ui.hFontTitle = CreateFontW(
        18, 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE,
        DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
        CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_DONTCARE, L"Segoe UI"
    );

    g_ui.hFontStatus = CreateFontW(
        15, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE,
        DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
        CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_DONTCARE, L"Segoe UI"
    );

    HICON hAppIcon = (HICON)LoadImageW(
        hInstance, MAKEINTRESOURCEW(1), IMAGE_ICON, 32, 32, LR_DEFAULTCOLOR | LR_SHARED
    );
    if (!hAppIcon) {
        hAppIcon = LoadIconW(NULL, IDI_APPLICATION);
    }

    SendMessageW(hWnd, WM_SETICON, ICON_BIG, (LPARAM)hAppIcon);
    SendMessageW(hWnd, WM_SETICON, ICON_SMALL, (LPARAM)hAppIcon);

    g_ui.hIconCtrl = CreateWindowExW(
        0, L"STATIC", NULL,
        WS_CHILD | WS_VISIBLE | SS_ICON,
        24, 22, 32, 32,
        hWnd, (HMENU)(INT_PTR)IDC_STATIC_ICON, hInstance, NULL
    );
    SendMessageW(g_ui.hIconCtrl, STM_SETICON, (WPARAM)hAppIcon, 0);

    g_ui.hTitleCtrl = CreateWindowExW(
        0, L"STATIC", L"Atualizando Rastro",
        WS_CHILD | WS_VISIBLE | SS_LEFT,
        70, 20, 360, 22,
        hWnd, (HMENU)(INT_PTR)IDC_STATIC_TITLE, hInstance, NULL
    );
    SendMessageW(g_ui.hTitleCtrl, WM_SETFONT, (WPARAM)g_ui.hFontTitle, TRUE);

    g_ui.hStatusCtrl = CreateWindowExW(
        0, L"STATIC", L"Iniciando atualização...",
        WS_CHILD | WS_VISIBLE | SS_LEFT | SS_PATHELLIPSIS,
        70, 44, 360, 20,
        hWnd, (HMENU)(INT_PTR)IDC_STATIC_STATUS, hInstance, NULL
    );
    SendMessageW(g_ui.hStatusCtrl, WM_SETFONT, (WPARAM)g_ui.hFontStatus, TRUE);

    g_ui.hProgressCtrl = CreateWindowExW(
        0, PROGRESS_CLASSW, NULL,
        WS_CHILD | WS_VISIBLE | PBS_SMOOTH,
        24, 80, 406, 20,
        hWnd, (HMENU)(INT_PTR)IDC_PROGRESS_BAR, hInstance, NULL
    );
    SendMessageW(g_ui.hProgressCtrl, PBM_SETRANGE32, 0, 100);
    SendMessageW(g_ui.hProgressCtrl, PBM_SETPOS, 0, 0);
}

static LRESULT CALLBACK updater_wnd_proc(HWND hWnd, UINT uMsg, WPARAM wParam, LPARAM lParam) {
    switch (uMsg) {
    case WM_CREATE: {
        const CREATESTRUCTW* cs = (const CREATESTRUCTW*)lParam;
        create_ui_controls(hWnd, cs->hInstance);
        return 0;
    }

    case WM_CTLCOLORSTATIC: {
        HDC hdcStatic = (HDC)wParam;
        SetTextColor(hdcStatic, RGB(30, 30, 30));
        SetBkMode(hdcStatic, TRANSPARENT);
        return (LRESULT)g_ui.hBgBrush;
    }

    case WM_ERASEBKGND: {
        HDC hdc = (HDC)wParam;
        RECT rc;
        GetClientRect(hWnd, &rc);
        FillRect(hdc, &rc, g_ui.hBgBrush);
        return 1;
    }

    case WM_CLOSE: {
        if (InterlockedCompareExchange(&g_ui.copyInProgress, 0, 0) != 0) {
            return 0;
        }

        DestroyWindow(hWnd);
        return 0;
    }

    case WM_APP_PROGRESS: {
        int percent = 0;
        wchar_t status[256] = {0};

        EnterCriticalSection(&g_ui.lock);
        percent = g_ui.progressPercent;
        copy_wide_str(status, sizeof(status) / sizeof(wchar_t), g_ui.statusText);
        LeaveCriticalSection(&g_ui.lock);

        if (g_ui.hProgressCtrl) {
            SendMessageW(g_ui.hProgressCtrl, PBM_SETPOS, (WPARAM)percent, 0);
        }

        if (g_ui.hStatusCtrl) {
            SetWindowTextW(g_ui.hStatusCtrl, status);
        }

        return 0;
    }

    case WM_APP_FINISHED: {
        DestroyWindow(hWnd);
        return 0;
    }

    case WM_APP_ERROR: {
        wchar_t errorMsg[1024] = {0};

        EnterCriticalSection(&g_ui.lock);
        copy_wide_str(errorMsg, sizeof(errorMsg) / sizeof(wchar_t), g_ui.errorText);
        LeaveCriticalSection(&g_ui.lock);

        MessageBoxW(
            hWnd,
            errorMsg[0] != L'\0' ? errorMsg : L"Erro desconhecido na atualização.",
            L"Rastro - Erro na Atualização",
            MB_OK | MB_ICONERROR
        );
        DestroyWindow(hWnd);
        return 0;
    }

    case WM_DESTROY: {
        if (g_ui.hFontTitle) {
            DeleteObject(g_ui.hFontTitle);
            g_ui.hFontTitle = NULL;
        }

        if (g_ui.hFontStatus) {
            DeleteObject(g_ui.hFontStatus);
            g_ui.hFontStatus = NULL;
        }

        if (g_ui.hBgBrush) {
            DeleteObject(g_ui.hBgBrush);
            g_ui.hBgBrush = NULL;
        }

        PostQuitMessage(0);
        return 0;
    }

    default:
        return DefWindowProcW(hWnd, uMsg, wParam, lParam);
    }
}

static bool parse_command_line_args(UpdaterConfig* config) {
    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    if (!argv || argc < 5) {
        if (argv) {
            LocalFree(argv);
        }

        MessageBoxW(
            NULL,
            L"Usage: updater.exe <PID> <TargetDir> <ExtractDir> <ExePath> [ZipPath]",
            L"Rastro - Portable Updater",
            MB_OK | MB_ICONWARNING
        );
        return false;
    }

    memset(config, 0, sizeof(*config));
    wchar_t* endPtr = NULL;
    unsigned long parsedPid = wcstoul(argv[1], &endPtr, 10);
    if (endPtr == argv[1] || *endPtr != L'\0') {
        LocalFree(argv);
        MessageBoxW(NULL, L"PID inválido informado ao updater.", L"Rastro - Portable Updater", MB_OK | MB_ICONERROR);
        return false;
    }

    config->mainPid = (DWORD)parsedPid;
    copy_wide_str(config->targetDir, UPDATER_PATH_CAP, argv[2]);
    copy_wide_str(config->extractDir, UPDATER_PATH_CAP, argv[3]);
    copy_wide_str(config->exePath, UPDATER_PATH_CAP, argv[4]);

    if (argc >= 6) {
        copy_wide_str(config->zipPath, UPDATER_PATH_CAP, argv[5]);
    }

    strip_trailing_slashes(config->targetDir);
    strip_trailing_slashes(config->extractDir);

    LocalFree(argv);
    return true;
}

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, PWSTR pCmdLine, int nCmdShow) {
    (void)hPrevInstance;
    (void)pCmdLine;
    (void)nCmdShow;

    INITCOMMONCONTROLSEX icex = {0};
    icex.dwSize = sizeof(icex);
    icex.dwICC = ICC_PROGRESS_CLASS | ICC_STANDARD_CLASSES;
    InitCommonControlsEx(&icex);

    UpdaterConfig config;
    if (!parse_command_line_args(&config)) {
        return 1;
    }

    InitializeCriticalSection(&g_ui.lock);
    g_ui.lockInitialized = true;

    WNDCLASSEXW wc = {0};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = updater_wnd_proc;
    wc.hInstance = hInstance;
    wc.hCursor = LoadCursorW(NULL, IDC_ARROW);
    wc.lpszClassName = L"RastroPortableUpdaterWindow";

    if (!RegisterClassExW(&wc)) {
        DeleteCriticalSection(&g_ui.lock);
        return 1;
    }

    const int winWidth = 460;
    const int winHeight = 150;
    const int screenWidth = GetSystemMetrics(SM_CXSCREEN);
    const int screenHeight = GetSystemMetrics(SM_CYSCREEN);
    const int posX = (screenWidth - winWidth) / 2;
    const int posY = (screenHeight - winHeight) / 2;

    g_ui.hWnd = CreateWindowExW(
        WS_EX_TOPMOST,
        wc.lpszClassName,
        L"Rastro - Portable Updater",
        WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU,
        posX, posY, winWidth, winHeight,
        NULL, NULL, hInstance, NULL
    );

    if (!g_ui.hWnd) {
        DeleteCriticalSection(&g_ui.lock);
        return 1;
    }

    ShowWindow(g_ui.hWnd, SW_SHOWNORMAL);
    UpdateWindow(g_ui.hWnd);

    HANDLE hWorkerThread = CreateThread(NULL, 0, update_worker_thread, &config, 0, NULL);
    if (!hWorkerThread) {
        DestroyWindow(g_ui.hWnd);
        DeleteCriticalSection(&g_ui.lock);
        return 1;
    }

    MSG msg;
    while (GetMessageW(&msg, NULL, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    WaitForSingleObject(hWorkerThread, INFINITE);
    CloseHandle(hWorkerThread);

    if (g_ui.lockInitialized) {
        DeleteCriticalSection(&g_ui.lock);
        g_ui.lockInitialized = false;
    }

    return 0;
}

int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPSTR lpCmdLine, int nCmdShow) {
    (void)lpCmdLine;
    return wWinMain(hInstance, hPrevInstance, GetCommandLineW(), nCmdShow);
}

int main(int argc, char* argv[]) {
    (void)argc;
    (void)argv;
    HWND hConsole = GetConsoleWindow();
    if (hConsole) {
        ShowWindow(hConsole, SW_HIDE);
    }

    return wWinMain(GetModuleHandleW(NULL), NULL, GetCommandLineW(), SW_SHOWNORMAL);
}
