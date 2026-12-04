export function browserProblem(scope=globalThis){
 if(!scope.WebGL2RenderingContext)return 'This browser cannot run the 3D city. Try an updated browser with WebGL 2 enabled.';
 return null;
}
