// backend/src/renderer/pptRenderer.js
// Single-slide PPTX renderer.  Two paths:
//   swimlane  → pipeline-stage + copilot/agent cards (DevOps style)
//   generic   → any other diagram (IaC, architecture, governance…)
// Both paths ALWAYS produce exactly ONE slide.

import PptxGenJS from 'pptxgenjs';
import { routeConnector } from './connectorRouter.js';

const SLIDE_W = 13.333;  // LAYOUT_WIDE inches
const SLIDE_H = 7.5;
const CANVAS_W = 1400;
const CANVAS_H = 900;

// ── Dark palette (no '#' — PptxGenJS rule) ────────────────────────
const D = {
  bg:'0D1117', hdr:'1E293B', hdrStroke:'334155', hdrText:'E2E8F0', sub:'64748B',
  pipe:'4338CA', pipeStroke:'6D64E8', pipeText:'EEF2FF', pipeAccent:'A5B4FC',
  cop:'064E3B',  copStroke:'10B981',  copText:'D1FAE5',
  agt:'451A03',  agtStroke:'F59E0B',  agtText:'FEF3C7',
  hum:'7F1D1D',  humStroke:'EF4444',  humText:'FEE2E2',
  met:'1E3A8A',  metStroke:'60A5FA',  metText:'DBEAFE',  metSub:'93C5FD',
  feed:'A855F7',
  ins1b:'1E40AF', ins1t:'93C5FD', ins2b:'065F46', ins2t:'6EE7B7',
};

// Semantic token → dark hex
const TOK = {
  pipeline:       {fill:'4338CA',stroke:'6D64E8',text:'EEF2FF'},
  copilot:        {fill:'064E3B',stroke:'10B981',text:'D1FAE5'},
  agent:          {fill:'451A03',stroke:'F59E0B',text:'FEF3C7'},
  human:          {fill:'7F1D1D',stroke:'EF4444',text:'FEE2E2'},
  auto:           {fill:'14532D',stroke:'4ADE80',text:'DCFCE7'},
  metric:         {fill:'1E3A8A',stroke:'60A5FA',text:'DBEAFE'},
  background:     {fill:'1E293B',stroke:'334155',text:'CBD5E1'},
  border:         {fill:'0F172A',stroke:'1E293B',text:'94A3B8'},
  'section-header':{fill:'0F172A',stroke:'334155',text:'E2E8F0'},
};
const tok = sc => TOK[sc] ?? TOK.pipeline;

// Shadow definition
const SH = () => ({type:'outer',color:'000000',opacity:0.4,blur:5,offset:2,angle:135});

// Scale canvas px → slide inches (always maps CANVAS_W×CANVAS_H → SLIDE_W×SLIDE_H)
const scX = px => (px / CANVAS_W) * SLIDE_W;
const scY = py => (py / CANVAS_H) * SLIDE_H;
const scW = pw => (pw / CANVAS_W) * SLIDE_W;
const scH = ph => (ph / CANVAS_H) * SLIDE_H;

// ── Swimlane detection ────────────────────────────────────────────
function isSwimlane(ast) {
  const types = new Set(ast.elements.map(el => el.type));
  return types.has('pipeline-stage') && (types.has('copilot-card') || types.has('agent-card'));
}

// ── Overlap guard ─────────────────────────────────────────────────
// Returns true if two elements overlap (with a 4px tolerance)
function overlaps(a, b) {
  const TOL = 4;
  return !(a.x + a.width  <= b.x + TOL ||
           b.x + b.width  <= a.x + TOL ||
           a.y + a.height <= b.y + TOL ||
           b.y + b.height <= a.y + TOL);
}

function validateNoOverlaps(elements) {
  const positioned = elements.filter(el =>
    el.x !== undefined && el.type !== 'connector'
  );
  const issues = [];
  for (let i = 0; i < positioned.length; i++) {
    for (let j = i + 1; j < positioned.length; j++) {
      if (overlaps(positioned[i], positioned[j])) {
        issues.push(`${positioned[i].id} ↔ ${positioned[j].id}`);
      }
    }
  }
  return issues;
}

// ── Generic renderer ──────────────────────────────────────────────
async function renderGeneric(pres, ast) {
  const { elements } = ast;
  const emap = Object.fromEntries(elements.map(el => [el.id, el]));
  const slide = pres.addSlide();
  slide.background = {color: D.bg};

  // Alternating row tint bands (visual rhythm)
  for (let b = 0; b < 8; b++) {
    if (b % 2 === 0) slide.addShape(pres.shapes.RECTANGLE, {
      x:0, y: b * (SLIDE_H/8), w: SLIDE_W, h: SLIDE_H/8,
      fill:{color:'FFFFFF',transparency:97}, line:{color:D.bg,width:0}
    });
  }

  // Shapes
  elements.forEach(el => {
    if (el.type === 'connector' || el.x === undefined) return;
    const t  = tok(el.semanticColor);
    const ex = scX(el.x), ey = scY(el.y), ew = scW(el.width), eh = scH(el.height);
    const rx = el.type === 'human-gate' ? 0.22
             : el.type === 'section-header' ? 0.06 : 0.08;

    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x:ex, y:ey, w:ew, h:eh,
      fill:{color:t.fill}, line:{color:t.stroke,width:1.5},
      rectRadius:rx, shadow:SH()
    });

    // Accent bar for pipeline stages
    if (el.type === 'pipeline-stage') {
      slide.addShape(pres.shapes.RECTANGLE, {
        x:ex, y:ey, w:Math.max(ew*0.015,0.04), h:eh,
        fill:{color:t.stroke}, line:{color:t.stroke,width:0}
      });
    }

    if (el.title) {
      const tH  = el.subtitle ? eh * 0.52 : eh;
      const fz  = el.type === 'section-header' ? 13
                : el.type === 'pipeline-stage'  ? 11 : 10;
      slide.addText(el.title, {
        x:ex, y:ey, w:ew, h:tH,
        fontFace:'Calibri', fontSize:fz, bold:true, color:t.text,
        align:'center', valign: el.subtitle ? 'bottom' : 'middle',
        wrap:true, autoFit:true, margin:[3,5,3,5]
      });
    }
    if (el.subtitle) {
      const subClr = el.type === 'pipeline-stage' ? D.pipeAccent : t.text;
      slide.addText(el.subtitle, {
        x:ex, y:ey + eh*0.52, w:ew, h:eh*0.44,
        fontFace:'Calibri', fontSize:8.5, color:subClr,
        align:'center', valign:'top', wrap:true, margin:[2,5,3,5]
      });
    }
  });

  // Edges
  elements.forEach(el => {
    (el.edges ?? []).forEach(edge => {
      const tgt = emap[edge.targetId];
      if (!tgt || tgt.x === undefined || el.x === undefined) return;
      const pts = routeConnector(el, tgt, elements);
      const dash = edge.style==='dashed' ? 'dash' : edge.style==='dotted' ? 'dot' : 'solid';
      const clr  = edge.type==='feedback-loop' ? D.feed
                 : edge.style==='dashed'         ? '64748B' : '6D64E8';

      for (let i = 0; i < pts.length-1; i++) {
        const [x1,y1]=pts[i], [x2,y2]=pts[i+1];
        const isLast = i === pts.length-2;
        slide.addShape(pres.shapes.LINE, {
          x:scX(Math.min(x1,x2)), y:scY(Math.min(y1,y2)),
          w:Math.abs(scX(x2)-scX(x1))||0.001,
          h:Math.abs(scY(y2)-scY(y1))||0.001,
          line:{color:clr,width:1.5,dashType:dash,endArrowType:isLast?'triangle':'none'}
        });
      }
      if (edge.label && pts.length >= 2) {
        const mp = pts[Math.floor(pts.length/2)];
        slide.addText(edge.label, {
          x:scX(mp[0])-0.35, y:scY(mp[1])-0.16, w:0.7, h:0.16,
          fontFace:'Calibri', fontSize:7, italic:true,
          color:clr, align:'center', valign:'middle'
        });
      }
    });
  });
}

// ── Swimlane renderer ─────────────────────────────────────────────
async function renderSwimlane(pres, ast) {
  const stages   = ast.elements.filter(el => el.type==='pipeline-stage');
  const copilots = ast.elements.filter(el => el.type==='copilot-card');
  const agents   = ast.elements.filter(el => el.type==='agent-card');
  const gates    = ast.elements.filter(el => el.type==='human-gate');
  const metrics  = ast.elements.filter(el => el.type==='metric-card');
  const N = stages.length;

  const title = ast.canvas.title ?? 'Enterprise Diagram';
  const sub   = 'Humans own intent, ethics & escalation  ·  Agents own execution, toil & pattern recognition';

  // Fixed column geometry (all in slide inches)
  const M=0.20, CW=3.0, TW=3.6, AW=3.0;
  const CX=M, TX=CX+CW+0.15, AX=TX+TW+0.15, RE=AX+AW;

  // Vertical geometry: allocate rows to fit N stages in SLIDE_H
  const HDR_H   = 0.52;   // main title bar
  const CHDR_H  = 0.26;   // column header bar
  const HDR_TOP = 0.12;
  const CHDR_Y  = HDR_TOP + HDR_H + 0.06;
  const ROW_START = CHDR_Y + CHDR_H + 0.05;
  const FOOTER_H  = gates.length>0 ? 0.36 : 0;
  const INS_H     = 0.36;
  const FOOTER_GAP= gates.length>0 ? 0.06 : 0;
  const INS_GAP   = 0.06;

  const availH = SLIDE_H - ROW_START - FOOTER_H - FOOTER_GAP - INS_H - INS_GAP - 0.08;
  const ROW_H  = availH / Math.max(N, 1);
  const STAGE_H = Math.min(ROW_H * 0.82, 0.58);
  const CARD_H  = Math.min(ROW_H * 0.86, 0.60);
  const FOOTER_Y = ROW_START + N * ROW_H + FOOTER_GAP;
  const INS_Y    = FOOTER_Y + FOOTER_H + INS_GAP;

  const rY = i => ROW_START + i * ROW_H;

  const slide = pres.addSlide();
  slide.background = {color:D.bg};

  // Alternating row tints
  for (let i=0;i<N;i++) if(i%2===0)
    slide.addShape(pres.shapes.RECTANGLE,{
      x:M, y:rY(i)-0.02, w:RE-M, h:ROW_H,
      fill:{color:'FFFFFF',transparency:97}, line:{color:D.bg,width:0}
    });

  // Main header
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE,{
    x:M,y:HDR_TOP,w:RE-M,h:HDR_H,
    fill:{color:D.hdr},line:{color:D.hdrStroke,width:1},rectRadius:0.06,shadow:SH()
  });
  slide.addText(title,{
    x:M,y:HDR_TOP,w:RE-M,h:HDR_H*0.60,
    fontFace:'Calibri',fontSize:17,bold:true,color:D.hdrText,align:'center',valign:'middle'
  });
  slide.addText(sub,{
    x:M,y:HDR_TOP+HDR_H*0.60,w:RE-M,h:HDR_H*0.38,
    fontFace:'Calibri',fontSize:7.5,color:D.sub,align:'center',valign:'middle'
  });

  // Column headers
  [[CX,CW,D.cop,D.copStroke,D.copText,'AI Copilot  (Assist)'],
   [TX,TW,'312E81',D.pipeStroke,D.pipeText,'DevOps Stage'],
   [AX,AW,'78350F',D.agtStroke,D.agtText,'Autonomous Agent  (Execute)']
  ].forEach(([x,w,fill,stroke,tc,lbl])=>{
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE,{x,y:CHDR_Y,w,h:CHDR_H,fill:{color:fill},line:{color:stroke,width:1},rectRadius:0.05});
    slide.addText(lbl,{x,y:CHDR_Y,w,h:CHDR_H,fontFace:'Calibri',fontSize:9.5,bold:true,color:tc,align:'center',valign:'middle'});
  });

  // Stage rows
  for (let i=0;i<N;i++){
    const y=rY(i);
    const sy=y+(ROW_H-STAGE_H)/2;
    const cy=y+(ROW_H-CARD_H)/2;
    const cop=copilots[i]??{}, agt=agents[i]??{}, stg=stages[i]??{};

    // Copilot card
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE,{x:CX,y:cy,w:CW,h:CARD_H,fill:{color:D.cop},line:{color:D.copStroke,width:1},rectRadius:0.06,shadow:SH()});
    slide.addText(cop.title??'AI Copilot',{x:CX,y:cy,w:CW,h:CARD_H*0.46,fontFace:'Calibri',fontSize:9,bold:true,color:D.copText,align:'center',valign:'bottom'});
    if(cop.subtitle) slide.addText(cop.subtitle,{x:CX+0.08,y:cy+CARD_H*0.46,w:CW-0.16,h:CARD_H*0.50,fontFace:'Calibri',fontSize:8,color:D.copText,align:'center',valign:'top',wrap:true});

    // Stage (purple)
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE,{x:TX,y:sy,w:TW,h:STAGE_H,fill:{color:D.pipe},line:{color:D.pipeStroke,width:1.5},rectRadius:0.07,shadow:SH()});
    slide.addShape(pres.shapes.RECTANGLE,{x:TX,y:sy,w:0.05,h:STAGE_H,fill:{color:D.pipeStroke},line:{color:D.pipeStroke,width:0}});
    // Step badge
    const bdgSz=Math.min(STAGE_H*0.36,0.22);
    slide.addShape(pres.shapes.OVAL,{x:TX+TW-bdgSz-0.05,y:sy+(STAGE_H-bdgSz)/2,w:bdgSz,h:bdgSz,fill:{color:'312E81'},line:{color:D.pipeStroke,width:1}});
    slide.addText(String(i+1),{x:TX+TW-bdgSz-0.05,y:sy+(STAGE_H-bdgSz)/2,w:bdgSz,h:bdgSz,fontFace:'Calibri',fontSize:7.5,bold:true,color:'A5B4FC',align:'center',valign:'middle'});
    // Stage title + subtitle
    const stageFz = STAGE_H > 0.40 ? 12 : 10;
    slide.addText(stg.title??`Stage ${i+1}`,{x:TX+0.08,y:sy,w:TW-bdgSz-0.15,h:STAGE_H*(stg.subtitle?0.50:1.0),fontFace:'Calibri',fontSize:stageFz,bold:true,color:D.pipeText,align:'center',valign:stg.subtitle?'bottom':'middle'});
    if(stg.subtitle) slide.addText(stg.subtitle,{x:TX+0.08,y:sy+STAGE_H*0.50,w:TW-0.16,h:STAGE_H*0.44,fontFace:'Calibri',fontSize:8,color:D.pipeAccent,align:'center',valign:'top'});

    // Agent card
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE,{x:AX,y:cy,w:AW,h:CARD_H,fill:{color:D.agt},line:{color:D.agtStroke,width:1},rectRadius:0.06,shadow:SH()});
    slide.addText(agt.title??'Autonomous Agent',{x:AX,y:cy,w:AW,h:CARD_H*0.46,fontFace:'Calibri',fontSize:9,bold:true,color:D.agtText,align:'center',valign:'bottom'});
    if(agt.subtitle) slide.addText(agt.subtitle,{x:AX+0.08,y:cy+CARD_H*0.46,w:AW-0.16,h:CARD_H*0.50,fontFace:'Calibri',fontSize:8,color:D.agtText,align:'center',valign:'top',wrap:true});

    // Horizontal connectors
    const sm=sy+STAGE_H/2, cm=cy+CARD_H/2;
    slide.addShape(pres.shapes.LINE,{x:CX+CW,y:cm,w:TX-(CX+CW),h:sm-cm||0.001,line:{color:D.copStroke,width:1.2,endArrowType:'triangle'}});
    slide.addShape(pres.shapes.LINE,{x:TX+TW,y:sm,w:AX-(TX+TW),h:cm-sm||0.001,line:{color:D.agtStroke,width:1.2,endArrowType:'triangle'}});

    // Vertical down arrow
    if(i<N-1){
      const nsy=rY(i+1)+(ROW_H-STAGE_H)/2;
      slide.addShape(pres.shapes.LINE,{x:TX+TW/2,y:sy+STAGE_H,w:0.001,h:nsy-(sy+STAGE_H),line:{color:D.pipeStroke,width:1.5,endArrowType:'triangle'}});
    }
  }

  // Feedback loop — right side (zero overlap)
  if (N > 1) {
    const lastSY=rY(N-1)+(ROW_H-STAGE_H)/2;
    const fstSY=rY(0)+(ROW_H-STAGE_H)/2;
    const lX=RE+0.16, bY=lastSY+STAGE_H+0.08;
    [[TX+TW/2,lastSY+STAGE_H],[TX+TW/2,bY],
     [TX+TW/2,bY],[lX,bY],
     [lX,bY],[lX,fstSY+STAGE_H/2],
     [lX,fstSY+STAGE_H/2],[TX+TW/2,fstSY+STAGE_H/2]
    ].reduce((a,p,i,arr)=>{if(i%2===1)a.push([arr[i-1],p]);return a;},[])
     .forEach(([[x1,y1],[x2,y2]],si,all)=>{
      slide.addShape(pres.shapes.LINE,{
        x:Math.min(x1,x2),y:Math.min(y1,y2),
        w:Math.abs(x2-x1)||0.001,h:Math.abs(y2-y1)||0.001,
        line:{color:D.feed,width:1.5,dashType:'dash',endArrowType:si===all.length-1?'triangle':'none'}
      });
    });
    slide.addText('Feedback',{x:lX+0.03,y:(bY+fstSY)/2-0.09,w:0.60,h:0.18,fontFace:'Calibri',fontSize:7.5,italic:true,color:D.feed,align:'left',valign:'middle'});
  }

  // Footer: human gate
  if (gates.length > 0 && FOOTER_H > 0) {
    const gate=gates[0];
    const gW=TW+0.4, gX=TX-0.2;
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE,{x:gX,y:FOOTER_Y,w:gW,h:FOOTER_H,fill:{color:D.hum},line:{color:D.humStroke,width:1.5},rectRadius:0.18,shadow:SH()});
    slide.addText(gate.title??'Human Review Gate',{x:gX,y:FOOTER_Y,w:gW,h:FOOTER_H*0.52,fontFace:'Calibri',fontSize:9,bold:true,color:D.humText,align:'center',valign:'bottom'});
    if(gate.subtitle) slide.addText(gate.subtitle,{x:gX,y:FOOTER_Y+FOOTER_H*0.52,w:gW,h:FOOTER_H*0.44,fontFace:'Calibri',fontSize:8,color:'FCA5A5',align:'center',valign:'top'});

    if (metrics.length > 0) {
      const met=metrics[0];
      slide.addShape(pres.shapes.ROUNDED_RECTANGLE,{x:AX,y:FOOTER_Y,w:AW,h:FOOTER_H,fill:{color:D.met},line:{color:D.metStroke,width:1.5},rectRadius:0.07,shadow:SH()});
      slide.addText(met.title??'Metric',{x:AX,y:FOOTER_Y,w:AW,h:FOOTER_H*0.52,fontFace:'Calibri',fontSize:9,bold:true,color:D.metText,align:'center',valign:'bottom'});
      if(met.subtitle) slide.addText(met.subtitle,{x:AX,y:FOOTER_Y+FOOTER_H*0.52,w:AW,h:FOOTER_H*0.44,fontFace:'Calibri',fontSize:8,color:D.metSub,align:'center',valign:'top'});
    }
  }

  // Insight footer boxes
  if (INS_Y + INS_H < SLIDE_H - 0.05) {
    const iW=(RE-M-0.12)/2;
    [[M,D.ins1b,D.ins1t,'Async ops by default','Agents run 24/7 — humans review, not execute'],
     [M+iW+0.12,D.ins2b,D.ins2t,'Feedback is instant','Monitor signals loop to Plan in real-time']
    ].forEach(([x,border,tc,ttl,s])=>{
      slide.addShape(pres.shapes.ROUNDED_RECTANGLE,{x,y:INS_Y,w:iW,h:INS_H,fill:{color:'0F172A'},line:{color:border,width:1},rectRadius:0.06});
      slide.addText(ttl,{x:x+0.08,y:INS_Y+0.02,w:iW-0.16,h:INS_H*0.48,fontFace:'Calibri',fontSize:9,bold:true,color:tc,align:'center',valign:'bottom'});
      slide.addText(s,{x:x+0.08,y:INS_Y+INS_H*0.50,w:iW-0.16,h:INS_H*0.46,fontFace:'Calibri',fontSize:7.5,color:D.sub,align:'center',valign:'top',wrap:true});
    });
  }
}

// ── Main export ───────────────────────────────────────────────────
export async function renderPpt(ast) {
  // Validate no overlaps (warn but don't throw)
  const issues = validateNoOverlaps(ast.elements);
  if (issues.length > 0) {
    console.warn('[pptRenderer] Layout overlap detected:', issues.join(', '));
  }

  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_WIDE';
  if (ast.canvas?.title) pres.title = ast.canvas.title;

  if (isSwimlane(ast)) {
    await renderSwimlane(pres, ast);
  } else {
    await renderGeneric(pres, ast);
  }
  return pres.write({outputType:'base64'});
}

function validateNoOverlaps(elements) {
  const pos = elements.filter(el => el.x!==undefined && el.type!=='connector');
  const issues=[];
  for(let i=0;i<pos.length;i++) for(let j=i+1;j<pos.length;j++){
    const a=pos[i],b=pos[j];
    if(!(a.x+a.width<=b.x+4||b.x+b.width<=a.x+4||a.y+a.height<=b.y+4||b.y+b.height<=a.y+4))
      issues.push(`${a.id}↔${b.id}`);
  }
  return issues;
}
