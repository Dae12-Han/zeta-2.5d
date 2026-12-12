import {deformPoint,gestureMesh} from './gesture-math.mjs';
export class GestureRenderer{
 constructor(canvas){
  this.canvas=canvas;const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false,antialias:true,preserveDrawingBuffer:true});if(!gl)throw new Error('이 브라우저에서 얼굴 반응을 표시할 수 없어요.');this.gl=gl;
  const compile=(type,source)=>{const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));return shader;};
  const program=gl.createProgram();gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec2 a_position;attribute vec2 a_uv;varying vec2 v_uv;void main(){v_uv=a_uv;gl_Position=vec4(a_position.x*2.-1.,1.-a_position.y*2.,0.,1.);}'));
  gl.attachShader(program,compile(gl.FRAGMENT_SHADER,`
   precision highp float;varying vec2 v_uv;uniform sampler2D u_image;
   uniform vec4 u_iris[2];uniform vec2 u_eye0[16];uniform vec2 u_eye1[16];uniform vec2 u_gaze;uniform vec3 u_chin;uniform float u_lift;uniform vec2 u_cheeks[2];uniform float u_blush;
   bool contains(vec2 p,bool right){bool inside=false;for(int i=0;i<16;i++){vec2 a=right?u_eye1[i]:u_eye0[i];vec2 b=i==0?(right?u_eye1[15]:u_eye0[15]):(right?u_eye1[i-1]:u_eye0[i-1]);if((a.y>p.y)!=(b.y>p.y)){float cross=(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x;if(p.x<cross)inside=!inside;}}return inside;}
   void main(){vec2 uv=v_uv;
    for(int i=0;i<2;i++){if(contains(v_uv,i==1)){vec4 iris=u_iris[i];vec2 offset=u_gaze*vec2(iris.z*.48,iris.z*.28);float d=length((v_uv-iris.xy-offset*.5)/vec2(iris.z*2.3,iris.z*1.9));float weight=1.-smoothstep(.4,1.,d);uv-=offset*weight;}}
    vec4 color=texture2D(u_image,uv);float shadow=exp(-pow((v_uv.x-u_chin.x)/u_chin.z,2.)*3.-pow((v_uv.y-u_chin.y-.055)/.045,2.)*2.);color.rgb*=1.-u_lift*shadow*.10;
    float blush=0.;for(int i=0;i<2;i++)blush+=exp(-dot((v_uv-u_cheeks[i])/vec2(.067,.042),(v_uv-u_cheeks[i])/vec2(.067,.042))*2.);color.rgb=mix(color.rgb,vec3(.94,.30,.42),min(.24,blush*u_blush*.24));gl_FragColor=color;
   }`));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));this.program=program;gl.useProgram(program);
  const {uv,indices}=gestureMesh();
  this.uv=uv;this.positions=uv.slice();this.positionBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.positionBuffer);gl.bufferData(gl.ARRAY_BUFFER,this.positions,gl.DYNAMIC_DRAW);
  let location=gl.getAttribLocation(program,'a_position');gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,2,gl.FLOAT,false,0,0);
  this.uvBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.uvBuffer);gl.bufferData(gl.ARRAY_BUFFER,this.uv,gl.STATIC_DRAW);location=gl.getAttribLocation(program,'a_uv');gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,2,gl.FLOAT,false,0,0);
  this.indexBuffer=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.indexBuffer);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);this.count=indices.length;
  this.texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.texture);for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
  this.uniforms=Object.fromEntries(['u_iris[0]','u_eye0[0]','u_eye1[0]','u_gaze','u_chin','u_lift','u_cheeks[0]','u_blush'].map(n=>[n,gl.getUniformLocation(program,n)]));
 }
 setSource(source,geometry){
  this.geometry=geometry;const gl=this.gl;gl.useProgram(this.program);gl.bindTexture(gl.TEXTURE_2D,this.texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
  const mesh=gestureMesh(geometry);this.uv=mesh.uv;this.positions=mesh.uv.slice();this.count=mesh.indices.length;
  gl.bindBuffer(gl.ARRAY_BUFFER,this.positionBuffer);gl.bufferData(gl.ARRAY_BUFFER,this.positions,gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,this.uvBuffer);gl.bufferData(gl.ARRAY_BUFFER,this.uv,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.indexBuffer);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
  gl.uniform4fv(this.uniforms['u_iris[0]'],new Float32Array(geometry.eyes.flatMap(e=>[e.center.x,e.center.y,e.radius,0])));
  geometry.eyes.forEach((e,i)=>gl.uniform2fv(this.uniforms[`u_eye${i}[0]`],new Float32Array(e.points.flatMap(p=>[p.x,p.y]))));gl.uniform3f(this.uniforms.u_chin,geometry.chin.x,geometry.chin.y,geometry.face.width*.6);
  gl.uniform2fv(this.uniforms['u_cheeks[0]'],new Float32Array(geometry.cheeks.flatMap(p=>[p.x,p.y])));
 }
 draw(state){
  if(!this.geometry)return;const gl=this.gl;
  for(let i=0;i<this.uv.length;i+=2){const p=deformPoint(this.uv[i],this.uv[i+1],state,this.geometry);this.positions[i]=p.x;this.positions[i+1]=p.y;}
  gl.viewport(0,0,this.canvas.width,this.canvas.height);gl.useProgram(this.program);gl.bindBuffer(gl.ARRAY_BUFFER,this.positionBuffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.positions);gl.uniform2f(this.uniforms.u_gaze,state.gazeX,state.gazeY);gl.uniform1f(this.uniforms.u_lift,state.lift);gl.uniform1f(this.uniforms.u_blush,state.blush||0);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.drawElements(gl.TRIANGLES,this.count,gl.UNSIGNED_SHORT,0);
 }
}
