#include <stdint.h>
#include <assert.h>
#include <dlfcn.h>
#include <stdio.h>
#include <stdlib.h>
typedef void *HWND,*HHOOK,*HMODULE;
typedef unsigned int UINT;
typedef uintptr_t WPARAM;
typedef intptr_t LPARAM,LRESULT;
typedef struct {HWND hwnd; UINT message; WPARAM wParam; LPARAM lParam;} MSG;
#define CALLBACK
#define HC_ACTION 0
#define PM_REMOVE 1
#define VK_MENU 18
#define WM_NULL 0
#define VK_SPACE 32
#define WM_KEYDOWN 256
#define WM_KEYUP 257
#define WM_SYSKEYDOWN 260
#define WM_SYSKEYUP 261
#define GA_ROOT 2
#define WH_GETMESSAGE 3
#define GetModuleHandleW(mod) RTLD_DEFAULT
#define GetProcAddress(host,sym) dlsym(host,sym)
#define RegisterWindowMessageW(name) 0xcaed
#define GAME ((HWND)3)
#define CHILD ((HWND)4)
#define OTHER ((HWND)7)
static HWND foreground=GAME;
static int altFlag;
static HWND GetForegroundWindow(void){return foreground;}
static HWND GetAncestor(HWND hwnd, int flag){assert(flag==GA_ROOT); return hwnd==CHILD?GAME:hwnd;}
static int GetKeyState(int key){assert(key==VK_MENU);return altFlag;}
static int GetCurrentThreadId(void){return 9;}
static int GetWindowThreadProcessId(HWND w,void *pid){assert(!pid);return w==GAME?9:40;}
static LRESULT CallNextHookEx(HHOOK h,int code,WPARAM wp,LPARAM lp){assert(!h&&code<=0&&wp<=1&&lp);return 555;}
typedef LRESULT (*Handler)(int,WPARAM,LPARAM);
static Handler installed;
static void check_messages(void);
static HHOOK SetWindowsHookExW(int id,Handler handler,HMODULE mod,unsigned int tid){
 assert(!mod&&id==WH_GETMESSAGE&&tid==9&&!installed);
 installed=handler;
 return (HHOOK)6;
}
static int UnhookWindowsHookEx(HHOOK h){assert(installed&&h==(HHOOK)6);installed=NULL;return 1;}
