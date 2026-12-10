import {automaticPack} from '../face-geometry.mjs';
import {squareMapping} from './portrait-layout.mjs';

export function expressionPack(base,joy,baseSize,joySize){
 const pack=automaticPack(base,joy,baseSize,joySize),view=squareMapping(...baseSize),b=base.bounds;
 const hairX=(base.anchors[0][0]+base.anchors[1][0])/2;
 return {...pack,textureSize:[2048,2048],touchView:pack.view,view,
  hairHit:{x:(hairX-view.x)/view.width,y:(b.y-b.height*.25-view.y)/view.height,rx:b.width*.9/view.width,ry:b.height*.4/view.height}};
}
export function touchPoint(point,{view,touchView}){
 return {x:(point.x*view.width+view.x-touchView.x)/touchView.width,y:(point.y*view.height+view.y-touchView.y)/touchView.height};
}
