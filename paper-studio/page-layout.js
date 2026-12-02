// Physical page used by both illustrated manuscript exports, in millimetres.
export const pageLayout={width:210,height:297,side:20,vertical:20};
export const bodyWidth=pageLayout.width-2*pageLayout.side;
export const bodyHeight=pageLayout.height-2*pageLayout.vertical;
export const twips=mm=>Math.round(mm*1440/25.4);
