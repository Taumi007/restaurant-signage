// Restaurant Signage – Druckkarten-Editor: Styles, Symbole und Grundgerüst der Oberfläche.

export const CSS = `
*{box-sizing:border-box}
html,body{margin:0;height:100%}
:root{
  --ui-bg:#111111; --ui-panel:#1c1c1c; --ui-panel2:#262626; --ui-line:#383838; --ui-ink:#e1e1e1; --ui-muted:#9e9e9e;
  --ui-accent:#03a9f4; --ui-accent-ink:#fff; --ui-warn:#ffa726; --ui-err:#ef5350; --ui-sel:color-mix(in srgb,var(--ui-accent) 22%,var(--ui-panel)); --desk:#0b0b0b;
  --ui-selb:color-mix(in srgb,var(--ui-accent) 55%,var(--ui-panel)); --ui-faint:#6b6b6b; --ui-chk1:#2c2c2c; --ui-chk2:#242424;
}
:root[data-theme="light"]{
  --ui-bg:#f5f5f5; --ui-panel:#ffffff; --ui-panel2:#f0f0f0; --ui-line:#dcdcdc; --ui-ink:#212121; --ui-muted:#6f6f6f;
  --ui-faint:#a5a5a5; --desk:#d9d9d9; --ui-chk1:#e6e6e6; --ui-chk2:#f4f4f4;
}
body{background:var(--ui-bg);color:var(--ui-ink);font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
restaurant-signage-print{display:block;height:100vh}
button,select,input,textarea{font:inherit;color:inherit}
svg.i{width:18px;height:18px;flex:none;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
svg.i.s{width:15px;height:15px}
.app{display:grid;grid-template-rows:auto 1fr;height:100vh}
.app[hidden],.home[hidden]{display:none}
.top{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px 16px;padding:8px 14px;background:var(--ui-panel);border-bottom:1px solid var(--ui-line)}
.top > .grp:last-child{justify-content:flex-end}
.top h1{font-size:16px;font-weight:700;margin:0;display:flex;align-items:center;gap:8px;min-width:0}
.top h1 span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.top h1 small{font-weight:400;font-size:12.5px;color:var(--ui-muted);white-space:nowrap}
/* Dokumentname über dem Papierformat: mehr Platz für den Namen */
#app .top h1{flex-direction:column;align-items:flex-start;gap:1px;line-height:1.2}
#app .top h1 span,#app .top h1 small{max-width:100%;overflow:hidden;text-overflow:ellipsis}
/* Startseite */
.home{display:grid;grid-template-rows:auto 1fr;height:100vh}
.home .top{display:flex}
.hmain{display:grid;grid-template-columns:260px minmax(0,1fr);min-height:0;overflow:hidden}
@media (max-width:760px){.hmain{grid-template-columns:1fr}.hnav{display:none}}
.hnav{overflow:auto;background:var(--ui-panel);border-right:1px solid var(--ui-line);padding:10px 8px 30px}
.hnav .nh{font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--ui-muted);padding:6px 8px 6px;font-weight:700}
.hf{display:flex;align-items:center;gap:7px;padding:6px 8px;border-radius:8px;cursor:pointer;border:2px dashed transparent;font-size:13.5px;user-select:none}
.hf:hover{background:var(--ui-panel2)}
.hf.on{background:var(--ui-sel);color:var(--ui-ink);font-weight:600}
.hf.over,.fcard.over{border-color:var(--ui-accent);background:color-mix(in srgb,var(--ui-accent) 14%,transparent)}
.hf .fn{flex:1;min-width:0;overflow-wrap:anywhere;line-height:1.25}
.hf .cnt{font-size:11.5px;color:var(--ui-muted)}
.hf .chv{display:inline-flex;width:18px;height:18px;align-items:center;justify-content:center;border-radius:4px;transition:transform .15s;flex:none;transform:rotate(-90deg)}
.hf .chv:hover{background:var(--ui-line)}.hf .chv.open{transform:none}.hf .chv.none{visibility:hidden}
.hf .chv svg{width:14px;height:14px}
.hf svg.fo{width:17px;height:17px;flex:none;color:#e0b44c}
.pset{max-width:880px}
.pset h2{margin:0 0 6px;font-size:18px}
.pset h4{margin:16px 0 6px}
.pslist{display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
.psrow{background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:10px}
.pshead{display:flex;align-items:center;gap:8px;padding:9px 12px;cursor:pointer;flex-wrap:wrap}
.pshead .grow{flex:1}
.pshead .muted,.pset .muted{color:var(--ui-muted);font-size:12.5px}
.pshead .chv{transition:transform .15s;color:var(--ui-muted)}
.psrow.open .pshead .chv{transform:rotate(90deg)}
.psrow.open .pshead{border-bottom:1px solid var(--ui-line)}
.psform{padding:10px 14px 12px}
.bdg{font-size:11px;padding:1px 7px;border-radius:9px;background:var(--ui-panel2);border:1px solid var(--ui-line);color:var(--ui-muted)}
.pstab{border-collapse:collapse;font-size:13px}
.pstab th{text-align:left;font-weight:600;color:var(--ui-muted);padding:4px 14px 4px 0;vertical-align:top}
.pstab td{padding:4px 10px 4px 0;vertical-align:middle}
.pstab.cmyk input{width:64px}
.pstab tr.bad input{border-color:var(--ui-warn)}
.pstab .sw{display:inline-block;width:26px;height:26px;border-radius:6px;border:1px solid var(--ui-line)}
.psul{margin:0;padding-left:20px;font-size:13px;line-height:1.6}
.pslegend{font-size:12.5px;line-height:1.7;background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:8px;padding:8px 12px}
.hhead{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:14px}
.hhead h2{margin:0;font-size:18px;flex:1;min-width:160px;display:flex;align-items:center;gap:8px}
.crumbs{display:flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:13px;color:var(--ui-muted);width:100%;margin-bottom:-4px}
.crumbs a{cursor:pointer;color:var(--ui-muted);text-decoration:none;padding:1px 4px;border-radius:5px;border:2px dashed transparent}
.crumbs a:hover{color:var(--ui-ink);background:var(--ui-panel2)}.crumbs a.over{border-color:var(--ui-accent)}
.hhead input[type=search]{width:240px;padding:6px 10px;border-radius:9px;border:1px solid var(--ui-line);background:var(--ui-panel2)}
.fcard{border:2px dashed transparent;outline:1px solid var(--ui-line);background:var(--ui-panel);border-radius:12px;padding:12px 14px;display:flex;align-items:center;gap:10px;cursor:pointer;min-height:64px}
.fcard:hover{outline-color:var(--ui-accent)}
.fcard svg{width:30px;height:30px;color:#e0b44c;flex:none}
.fcard b{display:block;overflow-wrap:anywhere}.fcard span{font-size:12px;color:var(--ui-muted)}
.dcard[draggable=true]{cursor:grab}
.dcard .fpath{display:block;font-size:11.5px;color:var(--ui-accent);margin-top:2px}
.hbody{overflow:auto;padding:18px 18px 40px}
.home{background:var(--ui-bg)}
.app.behind{position:fixed;inset:0;z-index:-1;pointer-events:none}
.dgrid{display:flex;flex-direction:column;gap:16px}
.dsec{font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--ui-muted);font-weight:700;margin:2px 0 -8px}
.frow{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.frow .fcard{min-height:0;padding:8px 12px;border-radius:10px}
.frow .fcard svg{width:24px;height:24px}
.dtiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.dlist{display:flex;flex-direction:column;border:1px solid var(--ui-line);border-radius:12px;background:var(--ui-panel);overflow:hidden}
.drow{display:grid;grid-template-columns:64px minmax(0,1fr) auto;align-items:center;gap:12px;padding:7px 10px;border-top:1px solid var(--ui-line)}
.drow:first-child{border-top:0}
.drow:hover{background:var(--ui-panel2)}
.drow[draggable=true]{cursor:grab}
.drow .th{width:64px;height:56px;display:flex;align-items:center;justify-content:center;background:var(--desk);border:0;border-radius:6px;padding:4px;cursor:pointer}
.drow .pg{background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:grid;gap:6%;padding:7% 6%;max-height:100%;max-width:100%}
.drow .pg i{display:block;background:repeating-linear-gradient(#c9c9c9 0 1px,transparent 1px 4px);opacity:.8}
.drow .inf{cursor:pointer;min-width:0}
.drow .inf b{display:block;overflow-wrap:anywhere;line-height:1.3}
.drow .inf span{font-size:12px;color:var(--ui-muted)}
.drow .fpath{display:block;font-size:11.5px;color:var(--ui-accent)}
.drow .act{display:flex;gap:2px}
img.pg{display:block;padding:0!important;object-fit:contain;background:#fff}
#hView{flex:none}
.dcard{border:1px solid var(--ui-line);background:var(--ui-panel);border-radius:12px;overflow:hidden;display:flex;flex-direction:column}
.dcard:hover{border-color:var(--ui-accent)}
.dcard .th{height:170px;background:var(--desk);display:flex;align-items:center;justify-content:center;cursor:pointer;border:0;width:100%;padding:12px}
.dcard .pg{background:#fff;box-shadow:0 3px 12px rgba(0,0,0,.35);display:grid;gap:6%;padding:7% 6%;max-height:100%;max-width:100%}
.dcard .pg i{display:block;background:repeating-linear-gradient(#c9c9c9 0 2px,transparent 2px 9px);opacity:.8}
.dcard .inf{padding:9px 12px 4px;cursor:pointer}
.dcard .inf b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dcard .inf span{font-size:12px;color:var(--ui-muted)}
.dcard .act{display:flex;gap:2px;padding:4px 8px 8px}
.hempty{color:var(--ui-muted);padding:40px;text-align:center;grid-column:1/-1}
/* Statusleiste, Seitenleisten einklappen/Breite */
.sbar{display:flex;align-items:center;gap:12px;padding:3px 10px;min-height:34px;background:var(--ui-panel);border-top:1px solid var(--ui-line);font-size:12.5px;color:var(--ui-muted)}
.sbar .tg{display:flex;align-items:center;gap:2px}
.sbar input[type=range]{width:90px;margin:0 2px}
#deskNote{display:inline-flex;align-items:center;gap:8px;min-width:0;overflow:hidden;white-space:nowrap}
#deskNote.flash{color:var(--ui-accent)}
.side{position:relative}
.rsz{position:absolute;top:0;bottom:0;width:7px;cursor:col-resize;z-index:4}
.side.l .rsz{right:-4px}.side.r .rsz{left:-4px}
.rsz:hover,.rsz.drag{background:color-mix(in srgb,var(--ui-accent) 45%,transparent)}
.side.cl > *:not(.strip){display:none!important}
.side .strip{display:none}
.side.cl .strip{display:flex;flex-direction:column;align-items:center;gap:8px;padding:8px 0}
.strip .vt{writing-mode:vertical-rl;transform:rotate(180deg);font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:var(--ui-muted);cursor:pointer}
.tabs .tb{margin-left:auto;align-self:center}
.dpop{min-width:250px}
/* Infos als Tooltip, einklappbare Abschnitte, Produktauswahl */
.ii{display:inline-flex;color:var(--ui-muted);cursor:help;vertical-align:-2px;margin-left:6px}
.ii:hover{color:var(--ui-accent)}
.ii svg.i{width:14px;height:14px}
.tipf > span:first-child,.tipf > label > span:first-child,.tipf.chk{text-decoration:underline dotted color-mix(in srgb,var(--ui-muted) 70%,transparent);text-underline-offset:3px}
[data-tip]{cursor:help}
[data-tip] input,[data-tip] select,[data-tip] textarea{cursor:auto}
.tip{position:fixed;z-index:120;max-width:320px;background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:8px;padding:7px 10px;font-size:12.5px;line-height:1.45;color:var(--ui-ink);box-shadow:0 8px 24px rgba(0,0,0,.45);pointer-events:none;white-space:pre-line;display:none}
details.sec{margin:14px 0 4px}
details.sec > summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:6px;margin-bottom:6px}
details.sec > summary::-webkit-details-marker{display:none}
details.sec > summary::before{content:"";width:7px;height:7px;border-right:2px solid var(--ui-muted);border-bottom:2px solid var(--ui-muted);transform:rotate(-45deg);transition:transform .15s;flex:none;margin-right:2px}
details.sec[open] > summary::before{transform:rotate(45deg)}
details.sec > summary h4{margin:0!important;display:flex;align-items:center}
.psum{display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--ui-line);border-radius:8px;padding:5px 6px 5px 10px}
.pdl .plist{max-height:min(60vh,520px)}
.dpop .dh{font-size:11.5px;color:var(--ui-muted);padding:6px 9px 2px;text-transform:uppercase;letter-spacing:.05em}
.dpop button.on{color:var(--ui-accent);font-weight:700}
.dpop .dcal{padding:6px 9px 4px}
.dpop .dcal input{width:100%}
.grp{display:flex;align-items:center;gap:7px}
.lbl{color:var(--ui-muted);font-size:12.5px}
.seg{display:inline-flex;background:var(--ui-panel2);border:1px solid var(--ui-line);border-radius:9px;padding:2px}
.seg button{border:0;background:none;padding:4px 10px;border-radius:7px;cursor:pointer;display:flex;align-items:center;gap:6px;color:var(--ui-muted)}
.seg button.on{background:var(--ui-accent);color:var(--ui-accent-ink);font-weight:700}
.btn{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--ui-line);background:var(--ui-panel2);padding:5px 11px;border-radius:9px;cursor:pointer;white-space:nowrap}
.btn:hover{border-color:var(--ui-accent)}
.btn:disabled{opacity:.4;cursor:default;border-color:var(--ui-line)}
.btn.sm{padding:3px 8px;font-size:12.5px}
.btn.primary{background:var(--ui-accent);color:var(--ui-accent-ink);border-color:var(--ui-accent);font-weight:700}
.chip{border:1px solid var(--ui-line);background:none;border-radius:99px;padding:3px 10px;cursor:pointer;font-size:12.5px;color:var(--ui-muted)}
.chip.on{border-color:var(--ui-accent);color:var(--ui-accent)}
input[type=date],input[type=number],select,input[type=text],textarea{background:var(--ui-panel2);border:1px solid var(--ui-line);border-radius:8px;padding:5px 8px;color-scheme:dark;width:100%}
input[type=number]{padding:4px 6px}
input[type=date]{width:auto}
input[type=range]{accent-color:var(--ui-accent);width:100%}
input[type=color]{height:30px;width:38px;padding:2px;background:none;border:1px solid var(--ui-line);border-radius:8px;flex:none}
.spacer{flex:1}
.zoomval{font-size:12.5px;color:var(--ui-muted);min-width:40px;text-align:right;font-variant-numeric:tabular-nums}
.status{font-size:12px;color:var(--ui-muted);display:flex;align-items:center;gap:6px;white-space:nowrap}
.status.live{color:var(--ui-accent)}
.main{display:grid;grid-template-columns:var(--wl,290px) minmax(0,1fr) var(--wr,340px);min-height:0}
.side{display:flex;flex-direction:column;background:var(--ui-panel);min-height:0}
.side.l{border-right:1px solid var(--ui-line)}
.side.r{border-left:1px solid var(--ui-line)}
.side-h{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:9px 10px 9px 12px;border-bottom:1px solid var(--ui-line)}
.side-h b{font-size:12.5px;letter-spacing:.05em;text-transform:uppercase;color:var(--ui-muted)}
.scroll{overflow:auto;flex:1;min-height:0}
.outline{padding:6px 6px 24px}
.row{display:flex;align-items:center;gap:7px;padding:5px 8px;border-radius:8px;cursor:pointer;border:1px solid transparent;user-select:none}
.row:hover{background:var(--ui-panel2)}
.row.sel{background:var(--ui-sel);border-color:var(--ui-selb)}
.row .grip{color:var(--ui-faint);cursor:grab}
.row .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row .m{color:var(--ui-muted);font-size:12px;white-space:nowrap}
.row.half{margin-left:16px}
.row.sub{margin-left:22px;padding:3px 8px;font-size:13px;color:var(--ui-muted)}
.row.sub.sel{color:var(--ui-ink)}
.row.pb{margin-top:9px;padding:3px 8px;color:var(--ui-muted);font-size:11.5px;text-transform:uppercase;letter-spacing:.05em}
.row.pb.pg{color:var(--ui-ink);font-weight:700}
.row.pb .line{flex:1;border-top:1px dashed var(--ui-line)}
.row.pb.err{color:var(--ui-err)}
.row.drop-before{box-shadow:0 -2px 0 var(--ui-accent)}
.cnt{font-size:11px;border-radius:6px;padding:0 5px;white-space:nowrap;color:var(--ui-muted);font-variant-numeric:tabular-nums;border:1px solid transparent}
.cnt.warn{background:var(--ui-warn);color:#1b1b1b;font-weight:700}
.cnt.err{background:var(--ui-err);color:#fff;font-weight:700}
.badge{font-size:11px;border-radius:6px;padding:0 6px;border:1px solid currentColor;white-space:nowrap;font-weight:400;text-transform:none;letter-spacing:0}
.badge.warn{color:var(--ui-warn)} .badge.err{color:var(--ui-err)} .badge.info{color:var(--ui-accent)}
.tabs{display:flex;gap:4px;padding:8px 10px 0;border-bottom:1px solid var(--ui-line)}
.tabs button{border:0;background:none;padding:7px 12px;border-bottom:2px solid transparent;cursor:pointer;color:var(--ui-muted)}
.tabs button.on{color:var(--ui-ink);border-color:var(--ui-accent);font-weight:700}
.insp{padding:12px 14px 30px}
.insp h3{margin:2px 0 12px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--ui-muted);display:flex;align-items:center;gap:8px}
.insp h4,.tpl-m h4{margin:18px 0 8px;font-size:12.5px;color:var(--ui-accent);font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.f{display:grid;gap:4px;margin-bottom:10px}
.f>span{font-size:12.5px;color:var(--ui-muted)}
.f2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.f3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.f4{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.chk{display:flex;align-items:center;gap:8px;margin:6px 0 10px;cursor:pointer}
.chk input{accent-color:var(--ui-accent);width:16px;height:16px}
.plist{max-height:230px;overflow:auto;border:1px solid var(--ui-line);border-radius:8px;padding:4px 8px}
.plist label,.plist .pr{display:flex;gap:8px;align-items:center;padding:2px 0;font-size:13px}
.plist input{accent-color:var(--ui-accent)}
.plist small{color:var(--ui-muted);margin-left:auto;white-space:nowrap}
.plist .gap{color:var(--ui-muted);font-style:italic}
.plist .x{border:0;background:none;cursor:pointer;color:var(--ui-muted);padding:0 2px;display:flex}
.plist .x:hover{color:var(--ui-err)}
.hint{font-size:12.5px;color:var(--ui-muted);line-height:1.45;margin:6px 0 10px}
.btns{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 10px}
.imgprev{background:repeating-conic-gradient(var(--ui-chk1) 0 25%,var(--ui-chk2) 0 50%) 0 0/14px 14px;border:1px solid var(--ui-line);border-radius:8px;padding:8px;display:flex;justify-content:center;margin-bottom:8px;min-height:40px}
.imgprev img{max-width:100%;max-height:70px}
.sty{border:1px solid var(--ui-line);border-radius:9px;margin-bottom:6px;background:var(--ui-panel2)}
.sty summary{display:flex;align-items:center;gap:8px;padding:7px 10px;cursor:pointer;list-style:none}
.sty summary::-webkit-details-marker{display:none}
.sty summary .sw{width:12px;height:12px;border-radius:3px;border:1px solid #0006;flex:none}
.sty summary .v{margin-left:auto;color:var(--ui-muted);font-size:12.5px;font-variant-numeric:tabular-nums}
.sty[open] summary{border-bottom:1px solid var(--ui-line)}
.sty .in{padding:10px}
.sizerow{display:grid;grid-template-columns:1fr 70px;gap:8px;align-items:center}
.colrow{display:flex;gap:6px;align-items:center}
.menu{position:fixed;z-index:50;background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:10px;padding:5px;box-shadow:0 10px 30px #000a;min-width:260px}
.menu button{display:flex;width:100%;align-items:center;gap:9px;border:0;background:none;padding:6px 9px;border-radius:7px;cursor:pointer;text-align:left}
.menu button:hover{background:var(--ui-panel2)}
.menu.ctx{min-width:230px}
.menu button:disabled{opacity:.4;cursor:default;background:none}
.menu .msep{height:1px;background:var(--ui-line);margin:4px 6px}
.modal-back{position:fixed;inset:0;background:#000a;z-index:60;display:flex;align-items:center;justify-content:center;padding:20px}
.modal{background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:12px;width:min(820px,100%);max-height:90vh;display:flex;flex-direction:column}
.modal .mh{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--ui-line)}
.modal .mh b{flex:1}
.modal .mb{overflow:auto;padding:12px 14px}
.tpl{display:grid;grid-template-columns:var(--c1,270px) 12px var(--c2,380px) 12px minmax(0,1fr);min-height:min(620px,75vh)}
.tsp{cursor:col-resize;position:relative;touch-action:none}
.tsp::after{content:"";position:absolute;top:0;bottom:0;left:5px;width:2px;border-radius:2px;background:var(--ui-line)}
.tsp:hover::after,.tsp.drag::after{background:var(--ui-accent)}
.tpl-l{display:flex;flex-direction:column;gap:2px}
.tpl-l .row{border:0;background:none;color:var(--ui-ink);text-align:left;width:100%;font:inherit}
.tpl-l .row.on{background:var(--ui-sel)}
.tpl-m{padding:0 10px;overflow:auto;max-height:75vh;min-width:0}
.tpl-l{min-width:0;overflow:auto;max-height:75vh}
.tpl-m h3{font-size:14px}
.tpl-r{overflow:auto;max-height:75vh;min-width:0;background:var(--desk);border-radius:8px;padding:14px}
.tpl-pv{width:max-content;margin:0 auto}
.tpl-catf{max-width:360px;margin:0 auto 12px}
.tpl-pv .page{box-shadow:0 4px 18px rgba(0,0,0,.4)}
.ovr{border:1px solid var(--ui-line);border-radius:8px;padding:7px 10px;margin:6px 0}
.ovr .chk{margin:4px 0 0}
.modal .mf{display:flex;justify-content:flex-end;gap:8px;padding:10px 14px;border-top:1px solid var(--ui-line)}
.mgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}
.mgrid button{border:1px solid var(--ui-line);background:repeating-conic-gradient(var(--ui-chk1) 0 25%,var(--ui-chk2) 0 50%) 0 0/14px 14px;border-radius:9px;padding:6px;cursor:pointer;display:flex;flex-direction:column;gap:5px;align-items:center}
.mgrid button:hover{border-color:var(--ui-accent)}
.mgrid img{width:100%;height:80px;object-fit:contain}
.mgrid span{font-size:12px;color:var(--ui-ink);background:var(--ui-panel);border-radius:5px;padding:0 5px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.loading{display:flex;align-items:center;justify-content:center;height:100vh;color:var(--ui-muted)}

.center{display:flex;flex-direction:column;min-width:0;min-height:0}
.ptools{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:6px 10px;background:var(--ui-panel);border-bottom:1px solid var(--ui-line)}
.ptools .tg{display:flex;align-items:center;gap:2px}
.ptools .tg + .tg{padding-left:10px;border-left:1px solid var(--ui-line)}
.ptools .spacer + .tg,.ptools .overwarn + .tg{border-left:0;padding-left:0}
.tb[hidden]{display:none!important}
.tb.overwarn{color:#1b1b1b;background:var(--ui-warn);font-weight:700}
.tb.overwarn:hover:not(:disabled){background:var(--ui-warn);filter:brightness(1.1)}
.tb{display:inline-flex;align-items:center;gap:6px;height:30px;min-width:30px;justify-content:center;border:1px solid transparent;background:none;border-radius:7px;cursor:pointer;color:var(--ui-ink);padding:0 6px}
.tb.txt{padding:0 9px}
.tb:hover:not(:disabled){background:var(--ui-panel2);border-color:var(--ui-line)}
.tb.on{background:var(--ui-accent);color:var(--ui-accent-ink);border-color:var(--ui-accent)}
.painting #pages .blk,.painting #pages .el,.painting #outline .row{cursor:copy}
.tb:disabled{opacity:.35;cursor:default}

.legend{display:none;align-items:center;gap:3px}
.legend.on{display:inline-flex}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-left:5px}
.legend .lm,.gl .m{background:rgba(255,155,40,.38)}
.legend .lp,.gl .p{background:rgba(70,200,120,.38)}
.legend .lg,.gl .g{background:rgba(190,110,255,.32)}
.legend .lc{border:1px dashed #4aa8ff}
.gl{position:absolute;inset:0;pointer-events:none;z-index:6}
.gl div{position:absolute}
.gl .c{outline:1px dashed rgba(74,168,255,.75);outline-offset:-.5px}
.gl .c.blkc{outline:1px solid rgba(74,168,255,.9)}
.gl .c.hov{outline:2px solid #ff4fa3;outline-offset:-1px}
.ginfo{position:fixed;z-index:80;display:none;pointer-events:none;background:var(--ui-panel);border:1px solid var(--ui-line);border-radius:8px;padding:6px 9px;font-size:12px;line-height:1.45;color:var(--ui-ink);max-width:340px;box-shadow:0 6px 20px rgba(0,0,0,.4)}
.ginfo b{color:var(--ui-accent)}
.ginfo .k{color:var(--ui-muted)}
.desk{flex:1;overflow:auto;background:var(--desk);position:relative;overscroll-behavior:contain}
.pages{display:flex;flex-direction:column;align-items:center;gap:22px;zoom:var(--z,0.75);width:max-content;min-width:100%;padding:60px 60px 80px 70px}
/* Leseansicht (Handy) */
.ro .main{grid-template-columns:minmax(0,1fr)}
.ro .side,.ro .ptools,.ro .sbar,.ro .ginfo,.ro #directBtn,.ro #exportBtn,.ro #cmykBtn,.ro #pubBtn,.ro #versBtn{display:none!important}
.vlist{display:flex;flex-direction:column;gap:4px;max-height:52vh;overflow:auto;margin:8px 0}
.vrow{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--ui-line);border-radius:8px}
.vrow .vt{flex:1;min-width:0}.vrow .vt b{display:block;font-weight:600}.vrow .vt span{color:var(--ui-muted);font-size:12px}
.vrow .badge{white-space:nowrap}
.ro .top{display:flex;flex-wrap:wrap;gap:8px;padding:8px 10px}
.ro .top > .grp:first-child{flex:1 1 100%;display:flex;align-items:center;gap:6px}
.ro .top > .grp{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
#roZoom{display:flex;gap:2px;flex:none}#roZoom[hidden]{display:none}
.ro .top h1{flex:1;min-width:0}
.ro .top h1 select{flex:1;min-width:0;max-width:100%;font-size:16px;font-weight:700;padding:5px 8px;border-radius:8px;border:1px solid var(--ui-line);background:var(--ui-panel2);color:var(--ui-ink)}
.ro .seg button{padding:6px 10px}
.ro .pages{padding:14px 14px 40px;gap:14px}
.ro .page{box-shadow:0 1px 6px rgba(0,0,0,.35)}
.ro .col.over{box-shadow:none}
.ro .fold{display:none}
.ro #pages .sel,.ro #pages .hov{outline:none!important;box-shadow:none!important}
.pwrap{position:relative}
.pnum{position:absolute;left:-40px;top:0;color:var(--ui-faint);font-size:13px;width:30px;text-align:right}

.page{
  --pbg:#fff; --ink:#1d1d1b; --green:#005737; --muted:#5a5657; --rule:#cfcfcf; --gold:#f9b304;
  background:var(--pbg);color:var(--ink);position:relative;overflow:hidden;
  line-height:1.28;display:flex;flex-direction:column;box-shadow:0 6px 30px rgba(0,0,0,.45)
}
.desk.dark .page{--pbg:#1d2220; --ink:#ebe8e1; --green:#97d6ad; --muted:#b4bbb6; --rule:#3d4743; --gold:#f2c35e}
.cols{flex:1;display:grid;min-height:0;padding:var(--mt) var(--mr) var(--mb) var(--ml);column-gap:var(--cg)}
.col{display:flex;flex-direction:column;min-height:0;min-width:0;position:relative}
.col .body{flex:1;min-height:0;overflow:hidden}
.col .foot{margin-top:auto;padding-top:3mm}
.col.over{box-shadow:0 0 0 2px var(--ui-err)}
.rules .col+.col::before{content:"";position:absolute;left:calc(var(--cg) / -2);top:0;bottom:0;border-left:.4pt solid var(--rule)}
.fold{position:absolute;top:0;bottom:0;border-left:1px dashed #ff4fa399;z-index:4;pointer-events:none}
.fmark{position:absolute;width:0;height:5mm;border-left:.25mm solid var(--muted);margin-left:-.125mm;z-index:4;pointer-events:none}
.fmark.t{top:2.5mm}.fmark.b{bottom:2.5mm}
.blk{position:relative;border-radius:1.2mm;margin:0 -1.2mm;padding:0 1.2mm;cursor:pointer}
.blk:hover{outline:1px dashed color-mix(in srgb,var(--green) 55%,transparent)}
.blk.sel{outline:1.5px solid var(--green)}
.h2{letter-spacing:.01em;line-height:1.2}
.h2 small{margin-left:2mm;text-transform:none}
.h2i{line-height:1.25}
.h3{font-weight:700;color:var(--green);margin:2mm 0 1mm}
.dish{display:grid;grid-template-columns:1fr auto;column-gap:8mm;break-inside:avoid}
.dish .p,.pt .p,.wine .p,.rec .p{text-align:right;font-variant-numeric:tabular-nums;min-width:var(--pw)}
.dish .d{grid-column:1}
.dish.flow .d{grid-column:1 / -1}
.pt{display:grid;column-gap:4mm;align-items:baseline;margin-bottom:2mm}
.pt:last-child{margin-bottom:0}
.pt .hd{text-align:right}
.pt .p{min-width:0}
.page .pf{font-size:.78em;font-weight:400}
.pt[data-vl]{position:relative}
.pt > i.vl{position:absolute;width:0;border-left:var(--vlw) var(--vls) var(--vlc);pointer-events:none;transform:translateX(-50%)}
.pt .u{text-align:right}
.pt .nm.b{font-weight:700}
.pt .ds{margin-left:1.6mm}
.pt .ds.bl{display:block;margin-left:0}
.tag{display:inline-block;font-size:.72em;color:var(--green);border:.25mm solid currentColor;border-radius:1mm;padding:0 .9mm;margin-left:1.6mm;line-height:1.35;vertical-align:.08em;text-transform:lowercase;font-weight:400;white-space:nowrap}
.alg{font-size:.62em;vertical-align:.55em;line-height:0;margin-left:.6mm;font-weight:400;font-style:normal;color:var(--muted);letter-spacing:.03em;text-transform:none;white-space:nowrap}
.alg.p{font-size:.72em;vertical-align:baseline;margin-left:1.2mm}
.tgs{float:right;margin-left:2mm}.tgs .tag:first-child{margin-left:0}
.tag .ti{width:1.1em;height:1.1em;vertical-align:-.18em;margin-right:.4mm}
.wine{display:grid;grid-template-columns:1fr auto;column-gap:8mm;break-inside:avoid}
.wine .o,.wine .l{grid-column:1}
.wine .u{min-width:12mm;text-align:right}
.wine.flow .o,.wine.flow .l{grid-column:1 / -1}
.rec{display:grid;grid-template-columns:1fr auto;column-gap:8mm}
.halves{display:grid;grid-template-columns:1fr 1fr;column-gap:8mm}
.hl{display:flex;flex-direction:column;gap:var(--hgap,0mm)}
.lay{display:grid;align-items:start}
.lay .lt{position:relative;overflow:hidden;background:#8882;break-inside:avoid}
.lay .lt img{display:block;width:100%;height:100%}
.lay .lt.wait::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,#fff3 50%,transparent 70%) 0 0/200% 100%;animation:ltw 1.2s linear infinite}
@keyframes ltw{to{background-position:-200% 0}}
.rbusy{position:fixed;inset:0;z-index:100;background:#000a;display:flex;align-items:center;justify-content:center}
.rbusy div{background:var(--ui-panel);color:var(--ui-ink);border-radius:10px;padding:18px 24px;min-width:280px;box-shadow:0 8px 30px #0008}
.rbusy progress{width:100%;margin-top:10px}
.hlr{position:relative;display:grid;grid-template-columns:var(--iw,50%) 1fr;background:var(--hbg);overflow:hidden;break-inside:avoid;color:#fff}
.hlr.r{grid-template-columns:1fr var(--iw,50%)}
.hlr .im{background:#0003 center/cover no-repeat;position:relative;min-height:100%}
.hlr.r .im{order:2}
.hlr .im::after{content:"";position:absolute;top:0;bottom:0;right:0;width:22%;background:linear-gradient(90deg,transparent,var(--hbg))}
.hlr.r .im::after{right:auto;left:0;background:linear-gradient(270deg,transparent,var(--hbg))}
.hlr.noimg{grid-template-columns:1fr}
.hlr.nf .im::after{display:none}
.hlr.t{grid-template-columns:1fr;grid-template-rows:var(--iw,50%) minmax(0,1fr)}
.hlr.t .im::after{top:auto;left:0;width:auto;height:22%;background:linear-gradient(180deg,transparent,var(--hbg))}
.hlr.t .tx{padding:3mm 6mm 5mm;align-items:center;text-align:center}
.hlr.t .ln{margin-left:auto;margin-right:auto}
.hlr .tx{display:flex;flex-direction:column;justify-content:center;padding:4mm 7mm 4mm 5mm;min-width:0}
.hlr.r .tx{padding:4mm 5mm 4mm 7mm}
.hlr .c{color:var(--hac);text-transform:uppercase;letter-spacing:.15em;font-size:var(--hfc)}
.hlr .n{font-size:var(--hfs);line-height:1.08;margin:1.2mm 0 2.4mm}
.hlr .ln{width:16mm;border-top:.7mm solid var(--hac);margin-bottom:2.6mm}
.hlr .d{font-size:var(--hfd);line-height:1.35;color:#e9e2d8}
.hlr .tg{display:flex;flex-wrap:wrap;gap:1.2mm;margin:0 0 2.6mm;font-size:var(--hft)}
.hlr.t .tg{justify-content:center}
.hlr .tg span{display:inline-flex;align-items:center;gap:.25em;background:#fff;color:var(--tc,#005737);border-radius:99px;padding:.18em .7em .14em;font-weight:700;line-height:1.1;white-space:nowrap}
.hlr .tg .ti{width:1.15em;height:1.15em;flex:none}
.hlr .p{color:var(--hac);font-size:var(--hfp);font-weight:800;padding-top:3mm;font-variant-numeric:tabular-nums}
.hlr .ph{color:#fff8;font-size:9pt;display:flex;align-items:center;justify-content:center}
.desk.dark .hlr{background:color-mix(in srgb,var(--hbg) 70%,#000)}
.page .blk.im .dish,.page .blk.im .wine{padding:var(--it) 0 var(--ib)!important;margin:0!important}
.page .blk.im .dish > :last-child,.page .blk.im .wine > :last-child{margin-bottom:0!important}
.page .blk.im .dish .p{align-self:start}
.page .blk.im .dish + .dish,.page .blk.im .wine + .wine{margin-top:var(--ig)!important}
.page .blk.im .pt + .pt{margin-top:var(--ig)!important}
.page .blk.im .pt{row-gap:calc(var(--it) + var(--ib) + var(--ig))!important;padding-top:var(--it)!important;margin-bottom:calc(var(--ib) + 1mm)!important}
.empty{color:var(--muted);font-style:italic;font-size:8pt}
.free{position:absolute;top:0;bottom:0;z-index:2}
.free.sel{outline:1.5px dashed var(--green);outline-offset:-3px}
.el{position:absolute;cursor:move;touch-action:none;white-space:pre-line;line-height:1.45}
.page .note{white-space:pre-line}
.page .tent{position:relative;margin:0 auto;box-sizing:border-box;border:.2mm solid #b5b5b5;display:flex;flex-direction:column}
.page .tent.nocut{border-color:transparent}
.page .tent .tp{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.5mm;text-align:center;padding:3mm 6mm;overflow:hidden}
.page .tent .tp.r{transform:rotate(180deg)}
.page .tent .tt{line-height:1.05;display:flex;align-items:center;justify-content:center;gap:.25em;flex-wrap:wrap}
.page .tent .tt.ta{opacity:.8}
.page .tent .ts{line-height:1.15;color:var(--muted);white-space:pre-line}
.page .tent .ic{display:inline-flex;line-height:1}.page .tent svg.tic{width:1em;height:1em}
.page .tent .fm{position:absolute;top:50%;width:6mm;border-top:.25mm solid #9a9a9a}
.page .tent .fm.l{left:-8mm}.page .tent .fm.r{right:-8mm}
.page .tent .fl{position:absolute;left:0;right:0;top:50%;border-top:.2mm dashed #d0d0d0;pointer-events:none}
@media print{.page .tent .fl{display:none}}
.page .body.tents{display:flex;flex-direction:column;justify-content:space-evenly}
#insp .ow > span:first-child::after,#insp .chk.ow::after{content:"eigener Wert";margin-left:6px;font-size:11px;color:var(--ui-warn);border:1px solid currentColor;border-radius:5px;padding:0 4px}
.el img{display:block;width:100%;pointer-events:none}
.el.free-r img{height:100%;object-fit:fill}
.el .ph{border:.4mm dashed var(--muted);color:var(--muted);font-size:8pt;text-align:center;padding:4mm 1mm}
.el.sel{outline:1px solid #39a0ff;outline-offset:.6mm}
.el:not(.sel):hover{outline:1px dashed #39a0ff88;outline-offset:.6mm}
.el .rz{position:absolute;right:-2.2mm;bottom:-2.2mm;width:3.2mm;height:3.2mm;background:#39a0ff;border:.4mm solid #fff;border-radius:50%;cursor:nwse-resize;display:none}
.el.sel .rz{display:block}
.guide{position:absolute;top:0;bottom:0;width:0;border-left:1px dashed #ff4fa3;display:none;z-index:3;pointer-events:none}
.guide.h{left:0;right:0;top:auto;bottom:auto;height:0;width:auto;border-left:0;border-top:1px dashed #ff4fa3}
.head{position:relative;flex:none;background:var(--hbg)}
.desk.dark .head.light{background:color-mix(in srgb,var(--hbg) 55%,#000)}
.el img.l-dark{display:none}.desk.dark .el img.l-dark{display:block}.desk.dark .el img.l-light{display:none}

@media print{
  html,body,restaurant-signage-print{background:#fff!important;height:auto}
  .lay .lt{background:none!important}.lay .lt.wait::after{display:none}
  .top,.side,.sbar,.home,.pnum,.rbusy,.guide,.rz,.fold,.menu,.modal-back,.ptools,.gl,.ginfo{display:none!important}
  .app,.main{display:block;height:auto}
  .desk{overflow:visible;background:#fff}
  .pages{zoom:1!important;gap:0;display:block;padding:0}
  .page{--pbg:#fff!important;--ink:#1d1d1b!important;--green:#005737!important;--muted:#5a5657!important;--rule:#cfcfcf!important;--gold:#f9b304!important;
        box-shadow:none;break-after:page;outline:none!important}
  .pwrap:last-child .page{break-after:auto}
  .head{background:var(--hbg)!important}
  .el img.l-light{display:block!important}.el img.l-dark{display:none!important}
  .el .ph{display:none}
  .blk,.el,.free,.col{outline:none!important;box-shadow:none!important}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}
.rasterize .pages{zoom:1!important}
.rasterize .lay .lt{background:none!important}.rasterize .lay .lt.wait::after{display:none}
.rasterize .page{--pbg:#fff!important;--ink:#1d1d1b!important;--green:#005737!important;--muted:#5a5657!important;--rule:#cfcfcf!important;--gold:#f9b304!important;box-shadow:none!important;outline:none!important}
.rasterize .head{background:var(--hbg)!important}
.rasterize .el img.l-light{display:block!important}.rasterize .el img.l-dark{display:none!important}
.rasterize .blk,.rasterize .el,.rasterize .free,.rasterize .col{outline:none!important;box-shadow:none!important}
.rasterize .col.over{background:none!important}
.pinfo{border:1px solid var(--ui-line);border-radius:8px;padding:8px 10px;margin:6px 0 10px;font-size:13px;line-height:1.45}
.pinfo.warn{border-color:var(--ui-warn);background:color-mix(in oklab,var(--ui-warn) 12%,transparent)}
.pinfo.err{border-color:var(--ui-err);background:color-mix(in oklab,var(--ui-err) 12%,transparent)}
.pinfo b{display:block;margin-bottom:2px}
.cmyk-drop{display:flex;align-items:center;gap:10px;justify-content:center;border:2px dashed var(--ui-line);border-radius:10px;padding:22px 14px;cursor:pointer;color:var(--ui-muted);margin-bottom:8px}
.cmyk-drop.over,.cmyk-drop:hover{border-color:var(--ui-accent,currentColor);color:inherit}
.cmyk-drop.busy{opacity:.5;pointer-events:none}
.cmyk-vars{display:flex;flex-direction:column;gap:4px;margin:0 0 8px}
.cmyk-bar{height:6px;border-radius:3px;background:var(--ui-line);margin-top:6px;overflow:hidden}
.cmyk-bar i{display:block;height:100%;background:var(--ui-accent,currentColor);transition:width .2s}
@media (max-width:1100px){ .main{grid-template-columns:min(var(--wl,290px),250px) minmax(0,1fr) min(var(--wr,340px),300px)} }
@media (max-width:820px){ .main{grid-template-columns:1fr;grid-template-rows:auto 1fr auto} .side{max-height:40vh} }
`;

export const SYMBOLS = `<svg width="0" height="0" style="position:absolute">
  <symbol id="i-book" viewBox="0 0 24 24"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5M8 7h7M8 11h7"/></symbol>
  <symbol id="i-moon" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></symbol>
  <symbol id="i-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></symbol>
  <symbol id="i-zoom" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5M8 11h6M11 8v6"/></symbol>
  <symbol id="i-fit" viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></symbol>
  <symbol id="i-cmyk" viewBox="0 0 24 24"><circle cx="9" cy="9" r="5"/><circle cx="15" cy="9" r="5"/><circle cx="12" cy="15" r="5"/></symbol>
  <symbol id="i-print" viewBox="0 0 24 24"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></symbol>
  <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></symbol>
  <symbol id="i-back" viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></symbol>
  <symbol id="i-pl" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 10l-2 2 2 2"/></symbol>
  <symbol id="i-pr" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16M9 10l2 2-2 2"/></symbol>
  <symbol id="i-cal" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></symbol>
  <symbol id="i-chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></symbol>
  <symbol id="i-edit" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/></symbol>
  <symbol id="i-open" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></symbol>
  <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></symbol>
  <symbol id="i-break" viewBox="0 0 24 24"><path d="M4 12h3M10 12h4M17 12h3M6 4v4h12V4M6 20v-4h12v4"/></symbol>
  <symbol id="i-colbreak" viewBox="0 0 24 24"><path d="M12 3v3M12 10v4M12 18v3M4 5h4v14H4M20 5h-4v14h4"/></symbol>
  <symbol id="i-grip" viewBox="0 0 24 24"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></symbol>
  <symbol id="i-cover" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="1"/><path d="M8 8h8M9 12h6"/></symbol>
  <symbol id="i-headr" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9h18"/></symbol>
  <symbol id="i-dish" viewBox="0 0 24 24"><path d="M3 14h18M5 14a7 7 0 0 1 14 0M12 5v2M4 18h16"/></symbol>
  <symbol id="i-list" viewBox="0 0 24 24"><path d="M4 6h10M4 12h10M4 18h10M18 6h2M18 12h2M18 18h2"/></symbol>
  <symbol id="i-wine" viewBox="0 0 24 24"><path d="M8 3h8l-1 7a3 3 0 0 1-6 0zM12 13v7M8 21h8"/></symbol>
  <symbol id="i-half" viewBox="0 0 24 24"><rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/></symbol>
  <symbol id="i-lay" viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></symbol>
  <symbol id="i-spot" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15l5-5 4 4M13 9h5M13 12h4M13 16h5"/></symbol>
  <symbol id="i-star" viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></symbol>
  <symbol id="i-tent" viewBox="0 0 24 24"><path d="M12 4L4 20M12 4l8 16M3 20h18"/><path d="M9 14h6"/></symbol>
  <symbol id="i-note" viewBox="0 0 24 24"><path d="M5 4h14v12l-4 4H5z"/><path d="M15 20v-4h4M8 9h8M8 13h5"/></symbol>
  <symbol id="i-head" viewBox="0 0 24 24"><path d="M6 4v16M18 4v16M6 12h12"/></symbol>
  <symbol id="i-text" viewBox="0 0 24 24"><path d="M5 6V4h14v2M12 4v16M9 20h6"/></symbol>
  <symbol id="i-qr" viewBox="0 0 24 24"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM16 16h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z"/></symbol>
  <symbol id="i-img" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/></symbol>
  <symbol id="i-link" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></symbol>
  <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></symbol>
  <symbol id="i-folder" viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></symbol>
  <symbol id="i-fplus" viewBox="0 0 24 24"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/><path d="M12 10v6M9 13h6"/></symbol>
  <symbol id="i-grid" viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/></symbol>
  <symbol id="i-copy" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></symbol>
  <symbol id="i-reset" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/></symbol>
  <symbol id="i-al" viewBox="0 0 24 24"><path d="M4 6h16M4 10h10M4 14h16M4 18h10"/></symbol>
  <symbol id="i-ac" viewBox="0 0 24 24"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></symbol>
  <symbol id="i-ar" viewBox="0 0 24 24"><path d="M4 6h16M10 10h10M4 14h16M10 18h10"/></symbol>
  <symbol id="i-x" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></symbol>
  <symbol id="i-sync" viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/></symbol>
  <symbol id="i-undo" viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></symbol>
  <symbol id="i-redo" viewBox="0 0 24 24"><path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></symbol>
  <symbol id="i-guides" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="1" stroke-dasharray="2 2"/><rect x="7" y="7" width="10" height="10"/></symbol>
  <symbol id="i-up" viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></symbol>
  <symbol id="i-down" viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></symbol>
  <symbol id="i-minus" viewBox="0 0 24 24"><path d="M5 12h14"/></symbol>
  <symbol id="i-warn" viewBox="0 0 24 24"><path d="M12 3L2 20h20z"/><path d="M12 10v4M12 17v.5"/></symbol>
  <symbol id="i-download" viewBox="0 0 24 24"><path d="M12 4v12M7 11l5 5 5-5M4 20h16"/></symbol>
  <symbol id="i-brush" viewBox="0 0 24 24"><rect x="4" y="3" width="14" height="6" rx="1.5"/><path d="M18 6h2v5h-8v3"/><rect x="10.5" y="14" width="3" height="7" rx="1"/></symbol>
  <symbol id="i-tpl" viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M8 8h8M8 12h8M8 16h5"/></symbol>
  <symbol id="i-upload" viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M4 20h16"/></symbol>
<symbol id="i-hist" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/></symbol>
<symbol id="i-pub" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z"/></symbol>
  <symbol id="i-cog" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/></symbol>
  <symbol id="i-page" viewBox="0 0 24 24"><path d="M6 2h9l4 4v16H6z"/><path d="M15 2v4h4M9 11h7M9 15h7"/></symbol>
</svg>`;

export const MARKUP = `<div class="home" id="home" hidden>
  <header class="top">
    <h1><svg class="i"><use href="#i-book"/></svg><span>Druckkarten</span></h1>
    <div class="spacer"></div>
    <button class="btn" id="hSettings" title="Papierformate, Block-Vorlagen, Standards für neue Dokumente, Direkt-Druck, Druckerei, Allergene"><svg class="i s"><use href="#i-cog"/></svg>Einstellungen</button>
    <button class="btn" id="hImport"><svg class="i s"><use href="#i-upload"/></svg>Importieren …</button>
    <button class="btn" id="hExport"><svg class="i s"><use href="#i-download"/></svg>Exportieren …</button>
    <button class="btn primary" id="hNew"><svg class="i s"><use href="#i-plus"/></svg>Neues Dokument</button>
  </header>
  <div class="hmain"><aside class="hnav" id="hnav"></aside><div class="hbody"><div class="hhead" id="hhead"></div><div class="dgrid" id="dgrid"></div></div></div>
</div>
<div class="home" id="pset" hidden>
  <header class="top">
    <h1><button class="tb" id="psBack" title="Zur Dokumentliste"><svg class="i"><use href="#i-back"/></svg></button><span>Druckkarten · Einstellungen</span></h1>
    <div class="spacer"></div>
  </header>
  <div class="hmain"><aside class="hnav" id="psnav"></aside><div class="hbody" id="psbody"></div></div>
</div>
<div class="app" id="app" hidden>
  <header class="top">
    <div class="grp" style="min-width:0">
      <button class="tb" id="backBtn" title="Zur Dokumentliste"><svg class="i"><use href="#i-back"/></svg></button>
      <h1 id="docTitle"></h1>
    </div>
    <div class="grp">
      <div class="seg" id="modeSeg" title="Vorschau: dunkel zum Arbeiten – gedruckt wird immer schwarz auf weiß"><button data-v="dark"><svg class="i s"><use href="#i-moon"/></svg>Dunkel</button><button data-v="light"><svg class="i s"><use href="#i-sun"/></svg>Druck</button></div>
      <div class="seg" id="langSeg"><button data-v="de">Deutsch</button><button data-v="en">English</button></div>
    </div>
    <div class="grp" id="roZoom" hidden><button class="tb" id="roOut" title="Verkleinern"><svg class="i s"><use href="#i-minus"/></svg></button><button class="tb txt" id="roFit" title="An Breite anpassen">Breite</button><button class="tb" id="roIn" title="Vergrößern"><svg class="i s"><use href="#i-plus"/></svg></button></div>
    <div class="grp">
      <button class="btn" id="directBtn" title="Ohne Dialog direkt an den Drucker – nur die Anzahl Kopien wird abgefragt" style="display:none"><svg class="i"><use href="#i-print"/></svg>Direkt-Druck</button>
      <button class="btn primary" id="exportBtn" title="Druckdialog öffnen – dort „Als PDF speichern“ wählen, Ränder: Keine"><svg class="i"><use href="#i-print"/></svg>Drucken / PDF</button>
      <button class="btn" id="cmykBtn" title="PDF für die Druckerei: im Browser als PDF speichern, Home Assistant wandelt es nach CMYK um"><svg class="i"><use href="#i-cmyk"/></svg>Druckerei (CMYK)</button>
      <button class="btn" id="pubBtn" title="Dieses Dokument als PDF der Gäste-Speisekarte veröffentlichen (zum Herunterladen)"><svg class="i"><use href="#i-pub"/></svg>Veröffentlichen</button>
      <button class="btn" id="versBtn" title="Frühere Stände dieses Dokuments ansehen und wiederherstellen"><svg class="i"><use href="#i-hist"/></svg>Versionen</button>
    </div>
  </header>
  <div class="main" id="main">
    <aside class="side l" id="sideL">
      <div class="strip"><button class="tb" data-side="l" title="Gliederung einblenden"><svg class="i s"><use href="#i-pl"/></svg></button><span class="vt" data-side="l">Gliederung</span></div>
      <div class="side-h"><b>Gliederung</b>
        <div class="grp"><button class="btn sm" id="addBlock" title="Block, Seiten- oder Spaltenumbruch nach der Auswahl einfügen"><svg class="i s"><use href="#i-plus"/></svg>Einfügen</button>
        <button class="tb" data-side="l" title="Gliederung ausblenden"><svg class="i s"><use href="#i-pl"/></svg></button></div></div>
      <div class="scroll"><div class="outline" id="outline"></div></div>
      <div class="rsz" data-rsz="l" title="Breite ziehen"></div>
    </aside>
    <div class="center">
      <div class="ptools" id="ptools">
        <div class="tg"><button class="tb txt" id="dateBtn" title="Preise gültig am – geplante Preisänderungen vorab ansehen"><svg class="i s"><use href="#i-cal"/></svg><span></span><svg class="i s"><use href="#i-chev"/></svg></button></div>
        <div class="tg"><button class="tb" id="undoBtn" title="Rückgängig (Strg/Cmd + Z)"><svg class="i s"><use href="#i-undo"/></svg></button><button class="tb" id="redoBtn" title="Wiederholen (Strg/Cmd + Umschalt + Z)"><svg class="i s"><use href="#i-redo"/></svg></button></div>
        <div class="tg"><button class="tb" id="tbUp" title="Block nach oben"><svg class="i s"><use href="#i-up"/></svg></button><button class="tb" id="tbDown" title="Block nach unten"><svg class="i s"><use href="#i-down"/></svg></button><button class="tb" id="tbDup" title="Duplizieren"><svg class="i s"><use href="#i-copy"/></svg></button><button class="tb" id="tbDel" title="Entfernen (Entf)"><svg class="i s"><use href="#i-trash"/></svg></button></div>
        <div class="tg"><button class="tb txt" id="tbFmt" title="Format übertragen: Format des ausgewählten Blocks oder Textes auf einen anderen übertragen (Klick = einmal, Doppelklick = mehrmals, Esc beendet)"><svg class="i s"><use href="#i-brush"/></svg>Format</button></div>
        <div class="tg"><button class="tb txt" id="tbGuides" title="Abstände anzeigen: Außenabstand, Innenabstand und Zeilenabstand jedes Elements einfärben (wird nicht gedruckt) – Element mit der Maus zeigen für Details"><svg class="i s"><use href="#i-guides"/></svg>Abstände</button></div>
        <div class="tg"><button class="tb txt" id="tbTpl" title="Vorlagen bearbeiten: so sehen neu eingefügte Blöcke in diesem Format aus"><svg class="i s"><use href="#i-tpl"/></svg>Vorlagen</button></div>
        <div class="spacer"></div>
        <button class="tb txt overwarn" id="overWarn" hidden><svg class="i s"><use href="#i-warn"/></svg><span></span></button>
      </div>
      <section class="desk" id="desk">
        <div class="pages" id="pages"></div>
      </section>
      <div class="sbar">
        <span class="status" id="status"></span>
        <span id="deskNote"></span>
        <div class="spacer"></div>
        <div class="tg" title="Zoom: auch Strg/Cmd + Mausrad"><button class="tb" id="zoomOut" title="Verkleinern"><svg class="i s"><use href="#i-minus"/></svg></button><input type="range" id="zoom" min="0.05" max="3" step="0.05"><button class="tb" id="zoomIn" title="Vergrößern"><svg class="i s"><use href="#i-plus"/></svg></button><span class="zoomval" id="zoomVal"></span><button class="tb" id="fit" title="Breite einpassen"><svg class="i s"><use href="#i-fit"/></svg></button></div>
      </div>
    </div>
    <div class="ginfo" id="ginfo"></div>
    <aside class="side r" id="sideR">
      <div class="strip"><button class="tb" data-side="r" title="Eigenschaften einblenden"><svg class="i s"><use href="#i-pr"/></svg></button><span class="vt" data-side="r">Eigenschaften</span></div>
      <div class="tabs" id="tabs"><button data-v="sel">Auswahl</button><button data-v="doc">Dokument</button><button data-v="sty">Textstile</button><button class="tb" data-side="r" title="Eigenschaften ausblenden"><svg class="i s"><use href="#i-pr"/></svg></button></div>
      <div class="scroll"><div class="insp" id="insp"></div></div>
      <div class="rsz" data-rsz="r" title="Breite ziehen"></div>
    </aside>
  </div>
</div>
<input type="file" id="fileIn" accept="image/*" hidden>
<style id="docstyle"></style>
<style id="pagesize"></style>`;
