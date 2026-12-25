#include <node_api.h>
#undef NAPI_MODULE_INIT
#define NAPI_MODULE_INIT() static napi_value init_test(napi_env env,napi_value exports)
#include "../desktop/alt-space.c"
#define ALT (1UL<<29)
#define REPEAT (1UL<<30)
static MSG run(int hc,WPARAM remove,HWND wnd,UINT msg,WPARAM key,LPARAM param,UINT expected){
 MSG e={wnd,msg,key,param};
 assert(installed(hc,remove,(LPARAM)&e)==555);
 assert(e.message==expected);
 if(msg==expected)assert(wnd==e.hwnd&&e.wParam==key&&e.lParam==param);
 if(expected==game_space)assert(e.hwnd==GAME&&e.lParam==0);
 return e;
}
static void check_messages(void){
 assert(installed&&game==GAME&&!held);
 run(0,0,GAME,WM_SYSKEYDOWN,VK_SPACE,ALT,WM_SYSKEYDOWN);
 run(-1,1,GAME,WM_SYSKEYDOWN,VK_SPACE,ALT,WM_SYSKEYDOWN);
 run(0,1,OTHER,WM_SYSKEYDOWN,VK_SPACE,ALT,WM_SYSKEYDOWN);
 foreground=OTHER;
 run(0,1,GAME,WM_SYSKEYDOWN,VK_SPACE,ALT,WM_SYSKEYDOWN);
 foreground=GAME;
 run(0,1,GAME,WM_KEYDOWN,VK_SPACE,0,WM_KEYDOWN);
 run(0,1,CHILD,WM_SYSKEYDOWN,VK_SPACE,ALT|REPEAT,WM_NULL);
 assert(!held);
 run(0,1,GAME,WM_SYSKEYUP,VK_SPACE,ALT,WM_SYSKEYUP);
 for(unsigned key=0;key<256;key++)if(key!=VK_SPACE)run(0,1,GAME,WM_SYSKEYDOWN,key,ALT,WM_SYSKEYDOWN);
 assert(run(0,1,CHILD,WM_SYSKEYDOWN,VK_SPACE,ALT,game_space).wParam==1 && held);
 run(0,1,CHILD,WM_SYSKEYDOWN,VK_SPACE,ALT|REPEAT,WM_NULL);
 run(0,1,GAME,WM_KEYDOWN,VK_SPACE,REPEAT,WM_NULL);
 assert(run(0,1,GAME,WM_KEYUP,VK_SPACE,REPEAT,game_space).wParam==0 && !held);
 assert(run(0,1,GAME,WM_SYSKEYDOWN,VK_SPACE,ALT,game_space).wParam==1 && held);
 assert(run(0,1,CHILD,WM_SYSKEYUP,VK_SPACE,ALT|REPEAT,game_space).wParam==0 && !held);
 altFlag=0x8000;
 assert(run(0,1,GAME,WM_KEYDOWN,VK_SPACE,0,game_space).wParam==1 && held);
 altFlag=0;
}
static napi_value simulate(napi_env env,napi_callback_info cb){
 (void)cb;check_messages();
 napi_value ret; api_napi_get_boolean(env, held, &ret);return ret;
}
static napi_value init(napi_env env, napi_value exports){
 assert(init_test(env,exports)==exports);
 napi_value call;
 assert(api_napi_create_function(env,"simulate",NAPI_AUTO_LENGTH,simulate,NULL,&call)==napi_ok);
 assert(api_napi_set_named_property(env,exports,"simulate",call)==napi_ok);
 return exports;
}
NAPI_MODULE_EXPORT napi_value napi_register_module_v1(napi_env env,napi_value exports){return init(env,exports);}
