// Folienübergänge und Einblend-Animationen einzelner Ebenen (Player, Auswahl im Panel).
// Übergänge laufen als CSS-Animationen auf den beiden Folien-Containern (.sbox.in / .sbox.out),
// Dauer über --td. Ebenen-Animationen auf .el mit Dauer --ed und Verzögerung --dl.

export const TRANSITIONS = [
  ["", "Standard"],
  ["random", "Zufällig"],
  ["fade", "Überblenden"],
  ["wipe", "Weicher Wisch"],
  ["light", "Lichtstreif"],
  ["iris", "Kreis aus der Mitte"],
  ["curtain", "Vorhang"],
  ["pageflip", "Umblättern"],
  ["blur", "Weichzeichnen"],
  ["zoom", "Zoom"],
  ["slide", "Schieben ←"],
  ["slideup", "Schieben ↑"],
  ["clock", "Uhrzeiger"],
  ["blinds", "Lamellen"],
  ["cube", "3D: Würfel"],
  ["door", "3D: Drehtür"],
  ["flap", "3D: Klappschild"],
  ["toss", "3D: Kartenwurf"],
  ["zoomfly", "3D: Zoom-Flug"],
  ["star", "Stern"],
  ["dots", "Punkte-Raster"],
  ["pop", "Aufspringen"],
  ["glitch", "Glitch"],
  ["kenburns", "Ken Burns (langsamer Zoom)"],
  ["cut", "Harter Schnitt"],
];
// „Zufällig“ ohne Einschränkung: die ruhigeren Übergänge (keine Effekte wie Glitch oder Stern)
export const RANDOM_TRANSITIONS = ["fade", "wipe", "light", "iris", "curtain", "pageflip", "blur", "zoom", "slide", "slideup", "clock", "blinds",
  "cube", "door", "flap", "toss", "zoomfly", "star", "dots", "pop", "glitch"];
export const RANDOM_DEFAULT = ["fade", "wipe", "light", "iris", "curtain", "pageflip", "blur"];

const MAP = {
  fade: ["t-fade", ""], kenburns: ["t-fade", ""], zoom: ["t-zoom", ""], slide: ["t-slide", "o-slide"], slideup: ["t-slideup", "o-slideup"],
  wipe: ["t-wipe", "o-dim"], light: ["t-light", "o-dim"], iris: ["t-iris", "o-dim"], curtain: ["t-curtain", "o-dim"], pageflip: ["t-under", "o-flip"],
  clock: ["t-clock", "o-dim"], blinds: ["t-blinds", "o-dim"], blur: ["t-blur", "o-fade"], cube: ["t-cube", "o-cube"], door: ["t-door", "o-door"],
  flap: ["t-flap", "o-dim"], toss: ["t-toss", "o-toss"], zoomfly: ["t-zoomfly", "o-zoomfly"], star: ["t-star", "o-dim"], dots: ["t-dots", "o-dim"],
  glitch: ["t-glitch", "o-quick"], pop: ["t-pop", "o-quick"], cut: ["", ""], none: ["", ""],
};
export function transitionClasses(type) {
  return MAP[type] || MAP.fade;
}

// Einblend-Animationen je Ebene: [Bezeichnung, Standarddauer ms]
export const ELEMENT_ANIMS = {
  rise: ["Aufsteigen", 1000],
  fade: ["Einblenden", 900],
  blur: ["Aus der Unschärfe", 1300],
  left: ["Von links", 1000],
  right: ["Von rechts", 1000],
  drop: ["Von oben (federnd)", 1000],
  pop: ["Aufploppen", 800],
  zoom: ["Heranzoomen", 1000],
  grow: ["Von unten aufziehen", 1000],
  wipe: ["Von links aufdecken", 1100],
  flipx: ["Aufklappen (3D)", 1000],
  kenburns: ["Kamerafahrt (langsamer Zoom)", 12000],
};
export const ELEMENT_ANIM_OPTIONS = [["", "Keine – mit der Folie"], ...Object.entries(ELEMENT_ANIMS).map(([k, [l]]) => [k, l])];

/** Verzögerung/Dauer in ms: eigene Angaben (Sekunden) oder Staffelung nach Reihenfolge */
export function elementAnimDefaults(l, order) {
  const num = (v) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));
  const d = num(l.anim_delay), u = num(l.anim_duration);
  return {
    delay: Math.round(d !== null ? d * 1000 : l.anim === "kenburns" ? 0 : 400 + order * 180),
    dur: Math.round(u !== null ? u * 1000 : (ELEMENT_ANIMS[l.anim] || [0, 1000])[1]),
  };
}

function star(R) {
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? R * 0.42 : R;
    pts.push(`${(50 + r * Math.cos(a) * 0.5625).toFixed(1)}% ${(50 + r * Math.sin(a)).toFixed(1)}%`);
  }
  return `polygon(${pts.join(",")})`;
}

// 3D-Übergänge: gemeinsamer Fluchtpunkt in der Bildmitte (perspective auf #stage), nicht je Folie –
// sonst zieht z. B. beim Würfel die Perspektive die neue Seite über die aktuelle
const P = "";
export const TRANSITION_CSS = `
@property --p{syntax:'<percentage>';inherits:false;initial-value:120%}
@property --a{syntax:'<angle>';inherits:false;initial-value:361deg}
@property --r{syntax:'<length>';inherits:false;initial-value:60px}
#stage{perspective:2400px;perspective-origin:50% 50%}
.anstage{position:relative;overflow:hidden;background:#000;perspective-origin:50% 50%}
.anstage .sbox{position:absolute;inset:0;overflow:hidden;z-index:1;will-change:opacity,transform;backface-visibility:hidden}
.anstage .sbox>canvas{position:absolute;left:0;top:0;width:100%;height:100%}
.anstage .els{position:absolute;inset:0;pointer-events:none}
.anstage .el{position:absolute;will-change:transform,opacity;backface-visibility:hidden}
.anstage .el>canvas{position:absolute;left:0;top:0;width:100%;height:100%}
.anstage canvas.pfx{position:absolute;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none}
#stage .sbox.in,.anstage .sbox.in{z-index:2}#stage .sbox.out,.anstage .sbox.out{z-index:1}
#stage .sbox.o-flip,#stage .sbox.o-toss,#stage .sbox.o-zoomfly,#stage .sbox.o-door,.anstage .sbox.o-flip,.anstage .sbox.o-toss,.anstage .sbox.o-zoomfly,.anstage .sbox.o-door{z-index:3}
.sbox.t-fade{animation:tr-fadein var(--td) ease both}
.sbox.t-zoom{animation:tr-zoom var(--td) ease both}
.sbox.t-slide{animation:tr-slidein var(--td) ease both}.sbox.o-slide{animation:tr-slideout var(--td) ease both}
.sbox.t-slideup{animation:tr-upin var(--td) ease both}.sbox.o-slideup{animation:tr-upout var(--td) ease both}
.sbox.t-wipe{-webkit-mask-image:linear-gradient(100deg,#000 calc(var(--p) - 18%),transparent calc(var(--p) + 18%));mask-image:linear-gradient(100deg,#000 calc(var(--p) - 18%),transparent calc(var(--p) + 18%));animation:tr-p var(--td) cubic-bezier(.6,0,.3,1) both}
.sbox.t-light{-webkit-mask-image:linear-gradient(100deg,#000 calc(var(--p) - 2%),transparent calc(var(--p) + 2%));mask-image:linear-gradient(100deg,#000 calc(var(--p) - 2%),transparent calc(var(--p) + 2%));animation:tr-p var(--td) cubic-bezier(.55,0,.35,1) both}
.sbox.t-blinds{-webkit-mask-image:linear-gradient(90deg,#000 calc(var(--p) - 30%),transparent var(--p));mask-image:linear-gradient(90deg,#000 calc(var(--p) - 30%),transparent var(--p));-webkit-mask-size:10% 100%;mask-size:10% 100%;animation:tr-pb var(--td) cubic-bezier(.5,0,.3,1) both}
.sbox.t-clock{-webkit-mask-image:conic-gradient(#000 var(--a),transparent calc(var(--a) + 1deg));mask-image:conic-gradient(#000 var(--a),transparent calc(var(--a) + 1deg));animation:tr-a var(--td) cubic-bezier(.6,0,.3,1) both}
.sbox.t-dots{-webkit-mask-image:radial-gradient(circle,#000 var(--r),transparent calc(var(--r) + 1px));mask-image:radial-gradient(circle,#000 var(--r),transparent calc(var(--r) + 1px));-webkit-mask-size:4% 7.1%;mask-size:4% 7.1%;-webkit-mask-position:center;mask-position:center;animation:tr-r var(--td) cubic-bezier(.5,0,.3,1) both}
.sbox.t-iris{animation:tr-iris var(--td) cubic-bezier(.6,0,.25,1) both}
.sbox.t-curtain{animation:tr-curtain var(--td) cubic-bezier(.7,0,.25,1) both}
.sbox.t-star{animation:tr-star var(--td) cubic-bezier(.7,0,.3,1) both}
.sbox.t-blur{animation:tr-blur var(--td) ease both}
.sbox.t-under{animation:tr-under var(--td) ease both}.sbox.o-flip{transform-origin:left center;animation:tr-flip var(--td) cubic-bezier(.5,0,.3,1) both}
.sbox.t-cube,.sbox.o-cube{transform-origin:50% 50% var(--half, 960px)}.sbox.t-cube{animation:tr-cubein var(--td) cubic-bezier(.6,0,.3,1) both}.sbox.o-cube{animation:tr-cubeout var(--td) cubic-bezier(.6,0,.3,1) both}
.sbox.t-door{animation:tr-doorin var(--td) cubic-bezier(.45,0,.3,1) both}.sbox.o-door{animation:tr-doorout var(--td) cubic-bezier(.45,0,.3,1) both}
.sbox.t-flap{transform-origin:top center;animation:tr-flap calc(var(--td) * 1.3) cubic-bezier(.25,1.45,.45,1) both}
.sbox.t-toss{animation:tr-tossin var(--td) cubic-bezier(.2,.75,.25,1) both;animation-delay:calc(var(--td) * .12)}.sbox.o-toss{animation:tr-tossout calc(var(--td) * .9) cubic-bezier(.55,0,.75,.3) both}
.sbox.t-zoomfly{animation:tr-zoomin var(--td) cubic-bezier(.2,.7,.2,1) both}.sbox.o-zoomfly{animation:tr-zoomout calc(var(--td) * .85) cubic-bezier(.5,0,.8,.4) both}
.sbox.t-glitch{animation:tr-glitch calc(var(--td) * .8) steps(1,end) both}
.sbox.t-pop{animation:tr-pop var(--td) cubic-bezier(.3,1.5,.5,1) both;animation-delay:calc(var(--td) * .15)}
.sbox.o-dim{animation:tr-dim var(--td) ease both}.sbox.o-fade{animation:tr-fadeout var(--td) ease both}.sbox.o-quick{animation:tr-fadeout calc(var(--td) * .45) ease both}
.tband{position:absolute;inset:0;z-index:4;pointer-events:none;opacity:0;background:linear-gradient(100deg,transparent 40%,rgba(255,226,160,.55) 49%,rgba(255,248,225,.9) 50%,rgba(255,226,160,.55) 51%,transparent 60%);background-size:300% 100%}
.tband.go{animation:tr-band var(--td) cubic-bezier(.55,0,.35,1) both}
@keyframes tr-fadein{from{opacity:0}}@keyframes tr-fadeout{to{opacity:0;filter:blur(12px)}}@keyframes tr-zoom{from{opacity:0;transform:scale(1.06)}}
@keyframes tr-slidein{from{transform:translateX(100%)}}@keyframes tr-slideout{to{transform:translateX(-100%)}}
@keyframes tr-upin{from{transform:translateY(100%)}}@keyframes tr-upout{to{transform:translateY(-100%)}}
@keyframes tr-p{from{--p:-20%}to{--p:120%}}@keyframes tr-pb{from{--p:0%}to{--p:130%}}@keyframes tr-a{from{--a:0deg}to{--a:361deg}}@keyframes tr-r{from{--r:0px}to{--r:120px}}
@keyframes tr-iris{from{clip-path:circle(0% at 50% 50%)}to{clip-path:circle(75% at 50% 50%)}}
@keyframes tr-curtain{from{clip-path:inset(0 50% 0 50%)}to{clip-path:inset(0 0 0 0)}}
@keyframes tr-star{from{clip-path:${star(0)}}to{clip-path:${star(420)}}}
@keyframes tr-blur{from{opacity:0;filter:blur(28px);transform:scale(1.06)}}
@keyframes tr-dim{to{filter:brightness(.55);transform:scale(.97)}}
@keyframes tr-under{from{filter:brightness(.35)}}@keyframes tr-flip{to{transform:${P} rotateY(-96deg);filter:brightness(.35)}}
@keyframes tr-cubein{from{transform:rotateY(-90deg);filter:brightness(.45)}}@keyframes tr-cubeout{to{transform:rotateY(90deg);filter:brightness(.45)}}
@keyframes tr-doorin{0%,50%{transform:${P} rotateY(-90deg);filter:brightness(.4)}100%{transform:${P} rotateY(0)}}@keyframes tr-doorout{0%{transform:${P} rotateY(0)}50%,100%{transform:${P} rotateY(90deg);filter:brightness(.4)}}
@keyframes tr-flap{from{transform:${P} rotateX(-100deg);filter:brightness(.3)}}
@keyframes tr-tossin{from{opacity:0;transform:${P} translate3d(0,-18%,500px) rotateX(-25deg) rotateZ(4deg)}}@keyframes tr-tossout{to{opacity:0;transform:${P} translate3d(-35%,55%,-300px) rotateX(35deg) rotateZ(-22deg)}}
@keyframes tr-zoomin{from{opacity:0;transform:scale(.3);filter:blur(16px)}}@keyframes tr-zoomout{to{opacity:0;transform:scale(2.4);filter:blur(10px)}}
@keyframes tr-glitch{0%{opacity:0}8%{opacity:1;clip-path:inset(40% 0 45% 0);transform:translateX(-3%);filter:hue-rotate(90deg) saturate(3)}18%{clip-path:inset(8% 0 72% 0);transform:translateX(4%)}28%{clip-path:inset(62% 0 18% 0);transform:translateX(-2%);filter:hue-rotate(-70deg) saturate(2)}38%{clip-path:inset(0 0 82% 0);transform:translateX(2.5%);filter:invert(1)}48%{clip-path:inset(25% 0 35% 0);transform:translateX(-1%);filter:hue-rotate(40deg)}58%{clip-path:inset(0);transform:translateX(.7%);filter:contrast(1.6)}70%{transform:translateX(-.3%);filter:none}82%,100%{clip-path:inset(0);transform:none;filter:none;opacity:1}}
@keyframes tr-pop{0%{opacity:0;transform:scale(.82)}55%{opacity:1}100%{opacity:1;transform:none}}
@keyframes tr-band{0%{opacity:1;background-position:120% 0}90%{opacity:1}100%{opacity:0;background-position:-20% 0}}
.el.run{animation-duration:var(--ed);animation-delay:var(--dl);animation-fill-mode:both;animation-timing-function:cubic-bezier(.3,.75,.4,1)}
.el.run.e-rise{animation-name:el-rise}.el.run.e-fade{animation-name:el-fade}.el.run.e-blur{animation-name:el-blur}
.el.run.e-left{animation-name:el-left}.el.run.e-right{animation-name:el-right}
.el.run.e-drop{animation-name:el-drop;animation-timing-function:cubic-bezier(.3,1.4,.5,1)}.el.run.e-pop{animation-name:el-pop;animation-timing-function:cubic-bezier(.3,1.6,.5,1)}
.el.run.e-zoom{animation-name:el-zoom}.el.run.e-grow{animation-name:el-grow}.el.run.e-wipe{animation-name:el-wipe;animation-timing-function:cubic-bezier(.6,0,.3,1)}
.el.run.e-flipx{transform-origin:center top;animation-name:el-flipx;animation-timing-function:cubic-bezier(.3,1.3,.5,1)}
.el.run.e-kenburns{animation:none}.el.run.e-kenburns>canvas{animation:el-kb var(--ed) cubic-bezier(.2,.6,.4,1) var(--dl) both}
@keyframes el-rise{from{opacity:0;transform:translate3d(0,6%,0)}to{transform:translate3d(0,0,0)}}
@keyframes el-fade{from{opacity:0}}
@keyframes el-blur{from{opacity:0;filter:blur(10px);transform:translate3d(0,4%,0) scale(1.04);clip-path:inset(0 0 100% 0)}to{clip-path:inset(-20% -5% -20% -5%);transform:translate3d(0,0,0)}}
@keyframes el-left{from{opacity:0;transform:translate3d(-12%,0,0)}to{transform:translate3d(0,0,0)}}
@keyframes el-right{from{opacity:0;transform:translate3d(12%,0,0)}to{transform:translate3d(0,0,0)}}
@keyframes el-drop{from{opacity:0;transform:translate3d(0,-25%,0)}to{transform:translate3d(0,0,0)}}
@keyframes el-pop{from{opacity:0;transform:scale(.6)}to{transform:scale(1)}}
@keyframes el-zoom{from{opacity:0;transform:scale(1.3)}to{transform:scale(1)}}
@keyframes el-grow{from{clip-path:inset(100% 0 0 0);transform:translate3d(0,4%,0)}to{clip-path:inset(0 0 0 0);transform:translate3d(0,0,0)}}
@keyframes el-wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes el-flipx{from{opacity:0;transform:perspective(1600px) rotateX(-90deg)}to{transform:perspective(1600px) rotateX(0)}}
@keyframes el-kb{from{transform:scale(1.14);filter:brightness(.55)}20%{filter:brightness(1)}to{transform:scale(1.02)}}
`;
