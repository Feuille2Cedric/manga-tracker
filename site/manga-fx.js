/* Tsugi — effet d'affichage uniquement : SFX « +1 » au clic sur un bouton +1.
   Aucun accès aux données ; le clic continue vers les gestionnaires existants. */
(()=>{
  const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('.plus[data-increment]');
    if(!button||button.disabled||reduce?.matches)return;
    const box=button.getBoundingClientRect(),fx=document.createElement('span');
    fx.className='sfx';fx.textContent='+1';fx.setAttribute('aria-hidden','true');
    fx.style.left=`${box.left+box.width/2}px`;fx.style.top=`${box.top}px`;
    document.body.append(fx);
    setTimeout(()=>fx.remove(),500);
  },true);
})();
