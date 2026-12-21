const modal=document.getElementById('modal'),
      city=document.getElementById('modalCity'),
      text=document.getElementById('modalText');

function closeModal(){modal.classList.remove('show')}
document.addEventListener('click',e=>{
  const b=e.target.closest('.notify');
  if(!b)return;
  city.textContent=b.dataset.city;
  text.textContent=b.dataset.text||text.dataset.default||text.textContent;
  modal.classList.add('show');
});
document.getElementById('close').onclick=closeModal;
modal.addEventListener('click',e=>{if(e.target===modal)closeModal()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()});

/* ---------- контент из content.json (его правит Telegram-бот) ---------- */
const h=(tag,cls,txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!=null)el.textContent=txt;return el};
const icon=name=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),u=document.createElementNS('http://www.w3.org/2000/svg','use');u.setAttribute('href','#i-'+name);s.append(u);return s};
const safeUrl=u=>/^https:\/\//.test(u||'')?u:'';

function eventCard(ev){
  const url=safeUrl(ev.url),soon=ev.status==='soon';
  let card;
  if(soon){card=h('button','card notify');card.dataset.city=ev.city}
  else if(url&&ev.status!=='soldout'){card=h('a','card');card.href=url;card.target='_blank';card.rel='noopener'}
  else card=h('div','card');
  const photo=ev.photo&&!/^[a-z]+:/i.test(ev.photo)?ev.photo:'';
  const tile=h('div','tile '+(photo?'tile-photo':(ev.color==='ink'?'tile-ink':'tile-red')));
  if(photo){const img=h('img');img.src=photo;img.alt='';tile.append(img)}
  const art=h('div','tile-art');
  art.append(h('span','tile-city',ev.city));
  if(ev.line)art.append(h('span','tile-line',ev.line));
  if(ev.status==='soldout')art.append(h('span','tile-badge','Sold out'));
  tile.append(art);
  const meta=h('div','card-meta'),info=h('div');
  info.append(h('p','card-title',ev.title),h('p','card-date',ev.date),h('p','card-place',ev.place));
  const act=h('span','card-action'+(ev.status==='soldout'?' sold-out':''));
  act.append(icon(soon?'bell':'ticket'),soon?'Узнать первым':ev.status==='soldout'?'Sold out':'Билеты');
  meta.append(info,act);
  card.append(tile,meta);
  return card;
}

async function loadContent(){
  const c=await fetch('content.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null);
  if(!c)return;
  document.querySelectorAll('[data-text]').forEach(el=>{const v=c.texts?.[el.dataset.text];if(v!=null)el.textContent=v});
  text.dataset.default=c.texts?.notifyText||'';
  document.querySelectorAll('[data-link]').forEach(el=>{const v=safeUrl(c.links?.[el.dataset.link]);if(v)el.href=v});
  const about=document.getElementById('aboutText');
  if(c.texts?.about)about.replaceChildren(...c.texts.about.split(/\n\s*\n/).map(p=>h('p',null,p.trim())));
  if(Array.isArray(c.events))document.getElementById('eventsGrid').replaceChildren(...c.events.map(eventCard));
}

/* ---------- плавный скролл + лёгкий параллакс (GSAP ScrollTrigger + Lenis) ---------- */
loadContent().finally(function(){
  if(!window.gsap||!window.ScrollTrigger)return;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  gsap.registerPlugin(ScrollTrigger);

  if(window.Lenis){
    const lenis=new Lenis({lerp:.09,smoothWheel:true});
    lenis.on('scroll',ScrollTrigger.update);
    gsap.ticker.add(t=>lenis.raf(t*1000));
    gsap.ticker.lagSmoothing(0);
    document.querySelectorAll('a[href^="#"]').forEach(a=>a.addEventListener('click',e=>{
      const href=a.getAttribute('href');
      if(href.length<2)return;
      const el=document.querySelector(href);
      if(el){e.preventDefault();lenis.scrollTo(el,{offset:-72})}
    }));
  }

  const scrub=(trigger,extra)=>({trigger,start:'top bottom',end:'bottom top',scrub:true,...extra});

  // hero: видео отстаёт от контента, контент растворяется
  gsap.to('.hero-video',{yPercent:18,ease:'none',scrollTrigger:scrub('.hero',{start:'top top'})});
  gsap.to('.hero-content',{yPercent:-25,opacity:0,ease:'none',scrollTrigger:scrub('.hero',{start:'top top',end:'75% top'})});

  // фото внутри плиток чуть плывут
  gsap.utils.toArray('.tile img,.media img').forEach(img=>{
    gsap.fromTo(img,{yPercent:-8,scale:1.16},{yPercent:8,scale:1.16,ease:'none',scrollTrigger:scrub(img.parentElement)});
  });

  // незаметный параллакс по всему сайту: заголовки секций и карточки едут с разной скоростью
  gsap.utils.toArray('.section-head').forEach(el=>{
    gsap.fromTo(el,{y:24},{y:-24,ease:'none',scrollTrigger:scrub(el.closest('.section'))});
  });
  gsap.utils.toArray('.grid .card, .rail .media').forEach((el,i)=>{
    const d=10+(i%3)*8;
    gsap.fromTo(el,{y:d},{y:-d,ease:'none',scrollTrigger:scrub(el.closest('.section'))});
  });
  gsap.utils.toArray('.about-cols p').forEach((el,i)=>{
    gsap.fromTo(el,{y:16+i*10},{y:-(16+i*10),ease:'none',scrollTrigger:scrub('.about')});
  });

});
