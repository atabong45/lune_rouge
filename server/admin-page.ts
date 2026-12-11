// Page d'administration (une seule page, sans dépendance). Tout le contenu vient de /api/admin/* après connexion.
export const ADMIN_HTML = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Lune Rouge — administration</title>
<style>
:root{--bg:#12141a;--card:#1c1f28;--ink:#eef0f5;--dim:#9aa1b2;--line:#2c3140;--red:#e5484d;--ok:#5fcf80;--blue:#6aa8ff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,Segoe UI,Roboto,sans-serif}
header{display:flex;gap:10px;align-items:center;padding:12px 18px;border-bottom:1px solid var(--line);flex-wrap:wrap}h1{font-size:17px;margin:0 auto 0 0}
nav button,button{background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:7px 12px;font:inherit;cursor:pointer}
nav button.on{border-color:var(--red);color:#fff}button.pri{background:var(--red);border-color:var(--red);color:#fff;font-weight:600}
main{padding:18px;max-width:1150px;margin:0 auto}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:14px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.kpi b{display:block;font-size:24px}.kpi span{color:var(--dim);font-size:12px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--dim);font-weight:600}
tr.g{cursor:pointer}tr.g:hover{background:#232735}.bar{height:10px;border-radius:5px;background:#2c3140;overflow:hidden;min-width:90px}.bar i{display:block;height:100%;background:var(--blue)}
.tag{display:inline-block;padding:1px 7px;border-radius:9px;font-size:12px;border:1px solid var(--line)}.v{color:var(--ok)}.w{color:var(--red)}
input,select{background:#12141a;color:var(--ink);border:1px solid var(--line);border-radius:7px;padding:7px 9px;font:inherit;width:100%}
label{display:block;color:var(--dim);font-size:12px;margin:8px 0 3px}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
#login{max-width:340px;margin:10vh auto}.err{color:var(--red);min-height:20px;margin-top:8px}.dim{color:var(--dim)}pre{white-space:pre-wrap;margin:0;font-size:12px}
</style></head><body>
<div id="login" class="card" hidden><h1>Lune Rouge · administration</h1>
<label>Identifiant</label><input id="u" autocomplete="username"><label>Mot de passe</label><input id="p" type="password" autocomplete="current-password">
<label>Code à 6 chiffres (application TOTP)</label><input id="c" inputmode="numeric" maxlength="6" autocomplete="one-time-code">
<div class="err" id="lerr"></div><button class="pri" id="lgo" style="width:100%">Se connecter</button></div>
<div id="app" hidden><header><h1>🌕 Lune Rouge · administration</h1><nav><button data-v="stats" class="on">Statistiques</button> <button data-v="games">Historique</button> <button data-v="settings">Paramètres</button> <button data-v="reports">Signalements</button></nav><button id="out">Déconnexion</button></header><main id="main"></main></div>
<script>
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const api=async(p,o)=>{const r=await fetch('/api/admin/'+p,Object.assign({credentials:'same-origin',headers:{'content-type':'application/json'}},o));if(r.status===401){show(false);throw new Error('401')}return r};
const pct=(a,b)=>b?Math.round(100*a/b)+' %':'–',dur=s=>Math.floor(s/60)+' min '+(s%60)+' s',dt=t=>new Date(t).toLocaleString('fr-FR');
const CAUSE={night:'dévoré la nuit',murder:'tué de jour',vote:'vote du village',hunter:'tir du chasseur',other:'monde (faune, lave, Brume)',autre:'autre'};
let view='stats',page=0,SPEC=null;
function show(ok){$('#login').hidden=ok;$('#app').hidden=!ok;if(ok)render()}
$('#lgo').onclick=async()=>{$('#lerr').textContent='';const r=await fetch('/api/admin/login',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({user:$('#u').value,password:$('#p').value,code:$('#c').value})});
 if(r.ok)show(true);else{const j=await r.json().catch(()=>({}));$('#lerr').textContent=j.error||'Connexion refusée.'}};
$('#c').onkeydown=e=>{if(e.key==='Enter')$('#lgo').click()};
$('#out').onclick=async()=>{await api('logout',{method:'POST'}).catch(()=>{});show(false)};
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{view=b.dataset.v;page=0;document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('on',x===b));render()});
const bar=(a,b)=>'<div class="bar"><i style="width:'+(b?100*a/b:0)+'%"></i></div>';
async function render(){const m=$('#main');m.innerHTML='<p class="dim">Chargement…</p>';try{
 if(view==='stats'){const s=await(await api('stats')).json(),st=s.stats,l=s.live;
  m.innerHTML='<div class="card grid">'+[['Parties jouées',st.games],['Victoires du village',pct(st.village,st.games)],['Victoires des loups',pct(st.loups,st.games)],['Durée moyenne',dur(st.avgDuration)],['Jours en moyenne',st.avgDays],['Joueurs humains (cumul)',st.humansPlayed],['Salons ouverts',l.lobbies],['Parties en cours',l.playing],['Connectés',l.online]].map(k=>'<div class="kpi"><b>'+k[1]+'</b><span>'+k[0]+'</span></div>').join('')+'</div>'+
  '<div class="card"><h3>Par taille de partie</h3><table><tr><th>Joueurs</th><th>Parties</th><th>Village gagne</th><th></th><th>Jours (moy.)</th></tr>'+st.bySize.map(r=>'<tr><td>'+r.n+'</td><td>'+r.games+'</td><td>'+pct(r.village,r.games)+'</td><td>'+bar(r.village,r.games)+'</td><td>'+r.avgDays+'</td></tr>').join('')+'</table></div>'+
  '<div class="card"><h3>Par rôle</h3><table><tr><th>Rôle</th><th>Joué</th><th>Survit</th><th>Gagne</th><th>Victimes faites</th></tr>'+st.roles.map(r=>'<tr><td>'+esc(r.role)+'</td><td>'+r.played+'</td><td>'+pct(r.survived,r.played)+'</td><td>'+pct(r.won,r.played)+'</td><td>'+(st.killsByRole[r.role]||0)+'</td></tr>').join('')+'</table></div>'+
  '<div class="card"><h3>Causes de mort</h3><table>'+Object.entries(st.causes).sort((a,b)=>b[1]-a[1]).map(c=>'<tr><td>'+esc(CAUSE[c[0]]||c[0])+'</td><td>'+c[1]+'</td><td>'+bar(c[1],Object.values(st.causes).reduce((a,b)=>a+b,0))+'</td></tr>').join('')+'</table></div>';}
 else if(view==='games'){const g=await(await api('games?limit=25&offset='+page*25)).json();
  m.innerHTML='<div class="card"><div style="display:flex;gap:10px;align-items:center;margin-bottom:8px"><b>'+g.total+' parties</b><a href="/api/admin/games.csv" style="color:var(--blue);margin-left:auto">Exporter en CSV</a><button id="pv">←</button><span>page '+(page+1)+'</span><button id="nx">→</button></div>'+
  '<table><tr><th>#</th><th>Date</th><th>Salon</th><th>Joueurs</th><th>Vainqueur</th><th>Jours</th><th>Durée</th></tr>'+g.rows.map((r,i)=>'<tr class="g" data-i="'+i+'"><td>'+r.id+'</td><td>'+dt(r.ts)+'</td><td>'+esc(r.code)+'</td><td>'+r.n+' ('+r.humans+' humains)</td><td><span class="tag '+(r.winner==='village'?'v':'w')+'">'+esc(r.winner)+'</span></td><td>'+r.days+'</td><td>'+dur(r.duration)+'</td></tr><tr hidden><td colspan="7" id="d'+i+'"></td></tr>').join('')+'</table></div>';
  $('#pv').onclick=()=>{if(page>0){page--;render()}};$('#nx').onclick=()=>{if((page+1)*25<g.total){page++;render()}};
  m.querySelectorAll('tr.g').forEach(tr=>tr.onclick=()=>{const r=g.rows[tr.dataset.i],d=tr.nextElementSibling;d.hidden=!d.hidden;if(d.hidden)return;
   d.firstChild.innerHTML='<p class="dim">'+esc(r.reason)+' · graine '+r.seed+' · '+r.stats.kills+' meurtres, '+r.stats.executed+' exécutions</p><table><tr><th>Joueur</th><th>Rôle</th><th>Fin</th></tr>'+r.players.map(p=>'<tr><td>'+esc(p.name)+(p.human?'':' <span class="dim">(bot)</span>')+'</td><td class="'+(p.camp==='loups'?'w':'v')+'">'+esc(p.role)+'</td><td>'+(p.alive?'en vie':'jour '+p.deathDay+' · '+esc(CAUSE[p.deathCause]||p.deathCause)+(p.killerRole?' (par un '+esc(p.killerRole)+')':''))+'</td></tr>').join('')+'</table>'+
   '<p><b>Votes</b></p>'+(r.votes.length?r.votes.map(v=>'<div>Jour '+v.day+' → <b>'+esc(v.result)+'</b> <span class="dim">'+esc(Object.entries(v.counts).map(c=>c[0]+' : '+c[1]).join(', '))+'</span></div>').join(''):'<span class="dim">aucun</span>')+
   '<p><b>Règles</b></p><pre class="dim">'+esc(Object.entries(r.cfg||{}).map(c=>c[0]+'='+c[1]).join('  '))+'</pre>'})}
 else if(view==='settings'){const s=await(await api('settings')).json();SPEC=s.spec;const L=s.labels;
  m.innerHTML='<div class="card"><h3>Règles par défaut des nouveaux salons</h3><p class="dim">Le créateur d\\'un salon part de ces valeurs et peut les modifier avant de lancer. Champ vide = valeur d\\'origine du jeu.</p><div class="row">'+Object.keys(SPEC).map(k=>'<div><label>'+esc(L[k]||k)+' <span class="dim">('+SPEC[k][1]+' à '+SPEC[k][2]+', origine '+SPEC[k][0]+')</span></label><input data-k="'+k+'" type="number" step="any" min="'+SPEC[k][1]+'" max="'+SPEC[k][2]+'" value="'+(s.settings.defaults[k]??'')+'" placeholder="'+SPEC[k][0]+'"></div>').join('')+'</div></div>'+
  '<div class="card"><h3>Serveur</h3><div class="row"><div><label>Secondes d\\'absence avant reprise par un bot</label><input id="tk" type="number" min="5" max="600" value="'+s.settings.takeoverDelay+'"></div><div><label>Nombre maximal de salons</label><input id="ml" type="number" min="1" max="2000" value="'+s.settings.maxLobbies+'"></div></div><p><button class="pri" id="sv">Enregistrer</button> <span id="svm" class="dim"></span></p></div>';
  $('#sv').onclick=async()=>{const d={};m.querySelectorAll('[data-k]').forEach(i=>{if(i.value!=='')d[i.dataset.k]=+i.value});const r=await api('settings',{method:'POST',body:JSON.stringify({defaults:d,takeoverDelay:+$('#tk').value,maxLobbies:+$('#ml').value})});$('#svm').textContent=r.ok?'Enregistré.':'Refusé.'}}
 else{const r=await(await api('reports')).json();m.innerHTML='<div class="card"><h3>Signalements</h3>'+(r.rows.length?'<table><tr><th>Date</th><th>Salon</th><th>Signalé</th><th>Par</th><th>Motif</th><th>Derniers messages</th></tr>'+r.rows.map(x=>'<tr><td>'+dt(x.ts)+'</td><td>'+esc(x.code)+'</td><td>'+esc(x.reported)+'</td><td>'+esc(x.reporter)+'</td><td>'+esc(x.why)+'</td><td><pre>'+esc(x.lines.join('\\n'))+'</pre></td></tr>').join('')+'</table>':'<p class="dim">Aucun signalement.</p>')+'</div>'}
 }catch(e){if(e.message!=='401')m.innerHTML='<p class="err">Erreur : '+esc(e.message)+'</p>'}}
fetch('/api/admin/me',{credentials:'same-origin'}).then(r=>r.json()).then(j=>{if(!j.enabled){document.body.innerHTML='<main><div class="card"><h1>Administration désactivée</h1><p>Définis ADMIN_USER, ADMIN_PASSWORD_HASH et ADMIN_TOTP_SECRET (voir DEPLOY.md, commande <code>npm run admin:hash</code>).</p></div></main>';return}show(!!j.ok)});
</script></body></html>`;
