// Windows x64, Electron main process. Chromium opens the window menu on
// WM_SYSCHAR(Space) before the game sees a keydown. Replace just this chord
// in our own UI thread's queue, before TranslateMessage can generate it.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <node_api.h>
#include <stdbool.h>
#include <string.h>

static HWND game;
static HHOOK filter;
static UINT game_space;
static bool held;

static LRESULT CALLBACK game_message(int code, WPARAM removal, LPARAM data) {
    if (code == HC_ACTION && (removal & PM_REMOVE) && game) {
        MSG *msg = (MSG *)data;
        if (msg->wParam == VK_SPACE &&
            (msg->message == WM_SYSKEYDOWN || msg->message == WM_KEYDOWN ||
             msg->message == WM_SYSKEYUP || msg->message == WM_KEYUP) &&
            GetForegroundWindow() == game && GetAncestor(msg->hwnd, GA_ROOT) == game) {
            bool up = msg->message == WM_SYSKEYUP || msg->message == WM_KEYUP;
            bool alt = (msg->lParam & (1UL << 29)) || (GetKeyState(VK_MENU) & 0x8000);
            if (!up && (alt || held) && (msg->lParam & (1UL << 30))) {
                // Includes Space held first, followed by Alt and a key repeat.
                msg->message = WM_NULL;
            } else if (up ? held : alt) {
                // The release can be WM_KEYUP if Alt was released first.
                held = !up;
                msg->hwnd = game;
                msg->message = game_space;
                msg->wParam = held;
                msg->lParam = 0;
            }
        }
    }
    return CallNextHookEx(NULL, code, removal, data);
}

static void detach(void *unused) {
    (void)unused;
    game = NULL;
    held = false;
    if (filter && UnhookWindowsHookEx(filter)) filter = NULL;
}

// Use the Node API exported by the running Electron binary even if renamed.
#define API_LIST(X) \
    X(napi_get_cb_info) X(napi_get_buffer_info) X(napi_get_boolean) \
    X(napi_create_function) X(napi_create_uint32) X(napi_set_named_property) \
    X(napi_add_env_cleanup_hook)
#define DECLARE(fn) static __typeof__(&fn) api_##fn;
API_LIST(DECLARE)

static napi_value capture(napi_env env, napi_callback_info cb) {
    napi_value arg, result;
    size_t count = 1, bytes = 0;
    void *buffer = NULL;
    HWND window = NULL;
    if (api_napi_get_cb_info(env, cb, &count, &arg, NULL, NULL) != napi_ok)
        return NULL;
    if (count && api_napi_get_buffer_info(env, arg, &buffer, &bytes) == napi_ok &&
        bytes == sizeof(window) && buffer)
        memcpy(&window, buffer, sizeof(window));
    if (!window || GetWindowThreadProcessId(window, NULL) != GetCurrentThreadId()) {
        detach(NULL);
    } else {
        if (!filter)
            filter = SetWindowsHookExW(WH_GETMESSAGE, game_message, NULL, GetCurrentThreadId());
        if (filter) game = window;
    }
    api_napi_get_boolean(env, game != NULL, &result);
    return result;
}

NAPI_MODULE_INIT() {
    HMODULE host = GetModuleHandleW(NULL);
#define LOAD(fn) if (!(api_##fn = (void *)GetProcAddress(host, #fn))) return NULL;
    API_LIST(LOAD)
    napi_value id, method;
    game_space = RegisterWindowMessageW(L"com.blockline.game.AltSpace");
    if (!game_space ||
        api_napi_create_uint32(env, game_space, &id) != napi_ok ||
        api_napi_set_named_property(env, exports, "message", id) != napi_ok ||
        api_napi_create_function(env, "capture", NAPI_AUTO_LENGTH, capture, NULL, &method) != napi_ok ||
        api_napi_set_named_property(env, exports, "capture", method) != napi_ok ||
        api_napi_add_env_cleanup_hook(env, detach, NULL) != napi_ok)
        return NULL;
    return exports;
}
