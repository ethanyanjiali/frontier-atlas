// Resizing changes the viewport, not the user's zoom or graph placement.
export function resizeCamera(camera,previous,next){
 if(next.width<=0||next.height<=0)return null;
 return {...camera,pan:{x:camera.pan.x+(previous.width>0?(next.width-previous.width)/2:0),y:camera.pan.y+(previous.height>0?(next.height-previous.height)/2:0)}};
}

// Rotation is a camera projection; axial placement snapshots remain untouched.
export function rotatePoint(point,degrees=0){
 const radians=degrees*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
 return {...point,x:point.x*c-point.y*s,y:point.x*s+point.y*c};
}
export function rotateCamera(camera,degrees,viewport){
 const rotation=((camera.rotation||0)+degrees+360)%360;
 const center={x:(viewport.width/2-camera.pan.x)/camera.scale,y:(viewport.height/2-camera.pan.y)/camera.scale};
 const next=rotatePoint(center,degrees);
 return {...camera,rotation,pan:{x:viewport.width/2-next.x*camera.scale,y:viewport.height/2-next.y*camera.scale}};
}

// A saved pan from another window size must not reopen onto an empty canvas.
export function cameraShowsNodes(camera,nodes,viewport){
 if(viewport.width<=0||viewport.height<=0)return true;
 return nodes.some(n=>{const p=rotatePoint(n,camera.rotation||0),x=p.x*camera.scale+camera.pan.x,y=p.y*camera.scale+camera.pan.y;return x>=0&&x<=viewport.width&&y>=0&&y<=viewport.height;});
}

// Fit every territory, including hidden descendants. Reveal thresholds only
// choose labels; they must never force the camera to crop the map.
export function fitTileCamera(bounds,viewport,rotation=0){
 if(!bounds||viewport.width<=0||viewport.height<=0)return null;
 const corners=[
  {x:bounds.x,y:bounds.y},{x:bounds.x+bounds.width,y:bounds.y},
  {x:bounds.x,y:bounds.y+bounds.height},{x:bounds.x+bounds.width,y:bounds.y+bounds.height}
 ].map(p=>rotatePoint(p,rotation));
 const left=Math.min(...corners.map(p=>p.x)),right=Math.max(...corners.map(p=>p.x));
 const top=Math.min(...corners.map(p=>p.y)),bottom=Math.max(...corners.map(p=>p.y));
 const side=Math.min(32,viewport.width*.1),above=Math.min(80,viewport.height*.15),below=Math.min(72,viewport.height*.15);
 const width=viewport.width-side*2,height=viewport.height-above-below;
 const scale=Math.min(width/Math.max(1,right-left),height/Math.max(1,bottom-top),1.2);
 return {scale,overviewScale:scale,rotation,pan:{x:viewport.width/2-(left+right)/2*scale,y:above+height/2-(top+bottom)/2*scale}};
}

// Leave generous room beyond the whole-map view, independent of saved zoom.
export function tileMinimumScale(bounds,viewport,rotation=0){
 return (fitTileCamera(bounds,viewport,rotation)?.scale||.0001)*.1;
}
