#include <JavaScriptCore/JavaScript.h>

// JavaScriptCoreGTK 4.1 exports the context-group watchdog from JSContextRefPrivate.h.
typedef bool (*MSExecutionTimeout)(JSContextRef, void *);
void JSContextGroupSetExecutionTimeLimit(JSContextGroupRef, double, MSExecutionTimeout, void *);
