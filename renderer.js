(function(global){
  'use strict';
  const {clamp,smooth,affine}=global.ZetaReaction;
  class FaceRenderer {
    constructor(canvas,base,joy,pack){
      Object.assign(this,{canvas,base,joy,pack});
      const gl=canvas.getContext('webgl',{alpha:true,antialias:true,preserveDrawingBuffer:true});
      if(!gl)throw new Error('이 브라우저에서는 표정 렌더링을 사용할 수 없어요.');
      this.gl=gl;
      const compile=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s;};
      const program=gl.createProgram();
      gl.attachShader(program,compile(gl.VERTEX_SHADER,'attribute vec2 a_position;attribute vec2 a_uv;varying vec2 v_uv;void main(){v_uv=a_uv;gl_Position=vec4(a_position.x*2.-1.,1.-a_position.y*2.,0.,1.);}'));
      gl.attachShader(program,compile(gl.FRAGMENT_SHADER,`
        precision mediump float;
        varying vec2 v_uv;
        uniform sampler2D u_base,u_aligned,u_whole;
        uniform vec4 u_regions[3];
        uniform vec3 u_color[3];
        uniform vec2 u_expression;
        uniform float u_compare;
        float region(vec4 r){return 1.-smoothstep(.72,1.,length((v_uv-r.xy)/r.zw));}
        void main(){
          vec4 base=texture2D(u_base,v_uv),joy=texture2D(u_aligned,v_uv);
          float l=region(u_regions[0])*u_expression.x;
          float r=region(u_regions[1])*u_expression.x;
          float m=region(u_regions[2])*u_expression.y;
          vec3 result=mix(base.rgb,clamp(joy.rgb+u_color[0],0.,1.),l);
          result=mix(result,clamp(joy.rgb+u_color[1],0.,1.),r);
          result=mix(result,clamp(joy.rgb+u_color[2],0.,1.),m);
          vec4 composed=vec4(result,base.a);
          if(u_compare>.5){float amount=max(u_expression.x,u_expression.y);composed=mix(base,texture2D(u_whole,v_uv),amount);}
          gl_FragColor=composed;
        }`));
      gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);this.program=program;
      this.uniforms=Object.fromEntries(['u_regions[0]','u_color[0]','u_expression','u_compare'].map(n=>[n,gl.getUniformLocation(program,n)]));
      this.cols=32;this.rows=48;const vertices=[],indices=[];
      for(let y=0;y<=this.rows;y++)for(let x=0;x<=this.cols;x++)vertices.push(x/this.cols,y/this.rows);
      for(let y=0;y<this.rows;y++)for(let x=0;x<this.cols;x++){const n=y*(this.cols+1)+x;indices.push(n,n+1,n+this.cols+1,n+1,n+this.cols+2,n+this.cols+1);}
      this.uv=new Float32Array(vertices);this.positions=new Float32Array(vertices);
      this.positionBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.positionBuffer);gl.bufferData(gl.ARRAY_BUFFER,this.positions,gl.DYNAMIC_DRAW);
      const pa=gl.getAttribLocation(program,'a_position');gl.enableVertexAttribArray(pa);gl.vertexAttribPointer(pa,2,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,this.uv,gl.STATIC_DRAW);
      const ua=gl.getAttribLocation(program,'a_uv');gl.enableVertexAttribArray(ua);gl.vertexAttribPointer(ua,2,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);this.indexCount=indices.length;
      this.textures=[0,1,2].map(()=>gl.createTexture());
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      this.rebuild();
    }
    surface(){const c=document.createElement('canvas');[c.width,c.height]=this.pack.textureSize||[720,864];return c;}
    rebuild(){
      const {gl,pack,base,joy}=this,v=pack.view;
      const normal=this.surface(),aligned=this.surface(),whole=this.surface();
      const width=normal.width,height=normal.height;
      const b=normal.getContext('2d',{willReadFrequently:true}),a=aligned.getContext('2d',{willReadFrequently:true});
      b.drawImage(base,v.x,v.y,v.width,v.height,0,0,width,height);
      whole.getContext('2d').drawImage(joy,v.x,v.y,v.width,v.height,0,0,width,height);
      const m=affine(pack.anchors.joy,pack.anchors.base),sx=width/v.width,sy=height/v.height;
      a.setTransform(m[0]*sx,m[1]*sy,m[2]*sx,m[3]*sy,(m[4]-v.x)*sx,(m[5]-v.y)*sy);a.drawImage(joy,0,0);
      const regions=pack.anchors.base.map((anchor,i)=>{const p=i<2&&pack.eyeCenters?pack.eyeCenters[i]:anchor,radii=i<2?pack.eyeRadii[i]:pack.mouthRadius;return [(p[0]-v.x)/v.width,(p[1]-v.y)/v.height,radii[0]/v.width,radii[1]/v.height];});
      const bp=b.getImageData(0,0,width,height).data,ap=a.getImageData(0,0,width,height).data;
      // Match nearby warm skin, avoiding the eyes and gray hair. Corrections are bounded.
      const correction=regions.flatMap(r=>{
        const sums=[0,0,0],count=[0];
        for(let y=Math.floor((r[1]-r[3]*1.25)*height);y<(r[1]+r[3]*1.25)*height;y++)for(let x=Math.floor((r[0]-r[2]*1.25)*width);x<(r[0]+r[2]*1.25)*width;x++){
          if(x<0||y<0||x>=width||y>=height)continue;
          const d=Math.hypot((x/width-r[0])/r[2],(y/height-r[1])/r[3]);if(d<.85||d>1.2)continue;
          const i=(y*width+x)*4;
          if(bp[i]<140||ap[i]<140||bp[i]-bp[i+1]<4||ap[i]-ap[i+1]<4||bp[i+1]<bp[i+2]||ap[i+1]<ap[i+2])continue;
          for(let c=0;c<3;c++)sums[c]+=bp[i+c]-ap[i+c];count[0]++;
        }
        return sums.map(n=>count[0]?clamp(n/count[0],-14,14)/255:0);
      });
      this.regions=regions;this.matrix=m;
      gl.useProgram(this.program);gl.uniform4fv(this.uniforms['u_regions[0]'],new Float32Array(regions.flat()));gl.uniform3fv(this.uniforms['u_color[0]'],new Float32Array(correction));
      [normal,aligned,whole].forEach((source,i)=>{
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,this.textures[i]);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
        gl.uniform1i(gl.getUniformLocation(this.program,['u_base','u_aligned','u_whole'][i]),i);
      });
      this.corrections=correction;
    }
    draw(reaction,compare=false){
      const {gl,canvas,positions,uv}=this;
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const strength=reduced?0:1,tilt=reaction.tilt.value*strength,press=reaction.press.value*strength;
      const h=this.pack.hairHit,mouthY=this.regions[2][1],pivotY=clamp(mouthY+.13,.4,.85);
      for(let i=0;i<uv.length;i+=2){
        const x=uv[i],y=uv[i+1],head=1-smooth(mouthY-.06,mouthY+.18,y),angle=tilt*head;
        const dx=x-h.x,dy=y-pivotY,c=Math.cos(angle),s=Math.sin(angle);
        const hair=Math.exp(-(((x-h.x)/h.rx)**2+((y-h.y)/h.ry)**2)*2)*(1-smooth(h.y+h.ry*.65,h.y+h.ry,y));
        positions[i]=h.x+dx*c-dy*s+reaction.hair.value*hair*strength;
        positions[i+1]=pivotY+dx*s+dy*c+press*head;
      }
      gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(this.program);
      gl.bindBuffer(gl.ARRAY_BUFFER,this.positionBuffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,positions);
      gl.uniform2f(this.uniforms.u_expression,clamp(reaction.eyes.value,0,1),clamp(reaction.smile.value,0,1));gl.uniform1f(this.uniforms.u_compare,compare?1:0);
      gl.drawElements(gl.TRIANGLES,this.indexCount,gl.UNSIGNED_SHORT,0);
    }
  }
  global.ZetaFaceRenderer=FaceRenderer;
})(window);
