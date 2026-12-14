import test from 'node:test';
import assert from 'node:assert/strict';
import {gestureCatalog,gestureAvailable} from './gesture-catalog.mjs';
import {modes} from './interaction-profiles.mjs';
import {GestureDemo} from './gestures.mjs';
import {targetedAction} from '../zeta/link.mjs';

const expected={
 lean:'*하루의 볼을 손바닥으로 살며시 받쳐 준다.*',tickle:'*하루의 턱 아래를 손끝으로 살살 간질인다.*',
 flick:'*장난스럽게 하루의 이마에 아주 가벼운 딱밤을 놓는다.*',kiss:'*하루의 볼에 가볍게 입을 맞춘다.*',
 boop:'*손끝으로 하루의 코끝을 가볍게 톡 건드린다.*',cheek:'*장난스럽게 하루의 볼을 아주 살짝 잡아당겼다가 놓는다.*',
 chin:'*하루의 턱을 살짝 받쳐 들어 올리며 눈을 맞춘다.*',gaze:'*하루의 눈앞에서 손가락을 천천히 움직여 시선을 끈다.*',
 pet:'*말없이 하루의 머리를 살살 쓰다듬는다.*'
};
test('all nine existing touch actions retain their target and user input sanitization',()=>{
 assert.deepEqual(Object.keys(gestureCatalog),Object.keys(expected));
 for(const [id,action]of Object.entries(expected)){
  const config=gestureCatalog[id];assert.equal(targetedAction(config.action,id,'하루'),action);
  assert.equal(targetedAction(config.action,id,'*하\n루\r*'),action);
  assert.equal(targetedAction(config.action,id,''),config.action);
 }
 assert.equal(targetedAction('*그대로 둔다.*','eye-contact','하루'),'*그대로 둔다.*');
});
test('general action preparation consumes eight catalog entries and excludes expression-only petting',()=>{
 assert.deepEqual(Object.keys(modes),Object.keys(expected).filter(id=>id!=='pet'));
 const actions=[];
 for(const id of Object.keys(modes)){
  assert.equal(modes[id],gestureCatalog[id]);
  const view=Object.assign(Object.create(GestureDemo.prototype),{mode:id,source:'test',draft:{value:'내 대사'},log:()=>{},onAction:value=>actions.push(value)});
  view.prepareAction();assert.equal(view.draft.value,gestureCatalog[id].action+'\n내 대사');
  assert.equal(targetedAction(actions.at(-1).action,actions.at(-1).mode,'하루'),expected[id]);
 }
});
test('catalog capabilities expose petting only with expressions and reject unknown modes',()=>{
 for(const id of Object.keys(modes))assert.equal(gestureAvailable(id),true);
 assert.equal(gestureAvailable('pet'),false);assert.equal(gestureAvailable('pet',{expressions:true}),true);
 assert.equal(gestureAvailable('missing'),false);assert.equal(gestureAvailable('toString'),false);
});
