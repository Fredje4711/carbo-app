const chapters = [
 ['Een maaltijd scannen',600,'Maak of kies een foto. Tik daarna op ‘Analyseer maaltijd’.',[
 ['L',21,127,143,44,'Maak foto','Tik hier om de camera te openen. Fotografeer het hele bord en bevestig de foto.'],
 ['R',210,127,143,44,'Kies foto','Staat de foto al op uw gsm? Kies ze uit uw foto’s. U hoeft geen nieuwe te maken.'],
 ['R',355,181,36,46,'De ronde i-knopjes','Tik op de i naast een knop voor een korte uitleg. Tik op ‘Begrepen’ om terug te gaan.',204],
 ['L',21,278,370,48,'Analyseer maaltijd','Na de fotokeuze wordt de knop donkerblauw en schuift hij zo nodig in beeld. Tik erop om te starten. Het resultaat verschijnt onder de foto.'],
 ['R',21,332,370,44,'Mijn maaltijden','Bekijk de laatste tien maaltijden die u op deze gsm hebt bewaard. Opnieuw bekijken kost geen scan.'],
 ['L',21,423,370,41,'Gratis scans en feedback','Links ziet u hoeveel scans u nog hebt. Via ‘Feedback & scans’ kunt u uw ervaring mailen en de ontvangen code voor onbeperkte scans invullen.']
 ]],
 ['Extra informatie toevoegen',717,'U kunt de foto aanvullen met wat u zelf weet. Typ het of spreek het in. Deze stap mag u overslaan.',[
 ['L',21,181,334,46,'Wat ziet de scanner niet?','Liggen er stukjes gebakken spek onder de sla? Tik op het driehoekje bij ‘Extra informatie’ om het tekstvak te openen.'],
 ['R',21,237,370,58,'Wat zet ik in het vak?','Eén detail is al genoeg. Bijvoorbeeld “Onder de sla ligt gebakken spek” of “De saus is cocktailsaus”. Weet u het gewicht? Schrijf dan bijvoorbeeld “200 g gekookte pasta”.'],
 ['L',21,301,112,44,'Spreek in','Liever niet typen? Tik op ‘Spreek in’. Geef zo nodig toegang tot de microfoon. Noem één detail of beschrijf uw hele maaltijd. Tik op ‘Stop opname’. Uw woorden verschijnen in hetzelfde tekstvak.'],
 ['R',21,345,370,44,'Tips voor een betere schatting','Tik hier voor tips over de foto en de porties. Tik nogmaals om de tips te sluiten.'],
 ['L',21,395,290,48,'Start de analyse','Lees de tekst even na en verbeter zo nodig de hoeveelheden. Zodra de foto erbij staat, tikt u op ‘Analyseer maaltijd’.'],
 ['R',319,395,72,48,'Wissen','Hiermee verwijdert u de huidige foto en tekst. Eerder bewaarde maaltijden blijven staan.']
 ]],
 ['Het resultaat begrijpen',615,'Voorbeeld met pasta en groentesaus. Uw eigen resultaat zal verschillen.',[
 ['R',21,19,370,30,'Zekerheid','‘Lage zekerheid’ betekent dat de scanner twijfelt. Controleer vooral de herkende ingrediënten en porties.'],
 ['L',21,57,370,77,'Schatting en bereik','In dit voorbeeld is 64 g de beste schatting van het totaal. Het geschatte bereik is 53 tot 76 g. De werkelijke hoeveelheid kan afwijken.'],
 ['R',21,142,370,123,'Per voedingsmiddel','Onder de naam staat de portie. Rechts staat de geschatte hoeveelheid koolhydraten in die portie.'],
 ['L',21,271,370,40,'Toelichting','Tik hier om te lezen welke aannames de scanner maakte en waarover hij twijfelt.'],
 ['R',21,319,370,44,'Bewaar maaltijd','Bewaar de foto, uw tekst en het resultaat op deze gsm. U vindt ze terug via ‘Mijn maaltijden’.'],
 ['L',21,371,132,60,'Portie verduidelijken','Pas de informatie aan en tik op ‘Opnieuw analyseren’. Dezelfde foto wordt gebruikt. Dit kost een nieuwe scan.'],
 ['R',199,371,192,60,'Nieuwe maaltijd','Bewaar eerst het resultaat als u het wilt terugzien. Tik daarna hier om opnieuw te beginnen.'],
 ['L',8,452,396,128,'Belangrijk','Dit blijft een schatting. Bepaal of wijzig uw insulinedosis of andere medicatie niet uitsluitend op basis van deze app.']
 ]]
];
const $=id=>document.getElementById(id);
const tabs=[...document.querySelectorAll('nav button')], pages=[];
const dialog=document.querySelector('dialog');
let current=0;
function make(tag,parent,cls='',label=''){
 const e=document.createElement(tag);e.className=cls;e.textContent=label;parent.append(e);return e;
}
chapters.forEach(([title,height,subtitle,items],i)=>{
 const page=make('section',$('pages'));pages.push(page);
 const heading=make('h2',page,'chapter',title);heading.tabIndex=-1;
 make('p',page,'subtitle',subtitle);
 const stage=make('div',page,'stage');
 const phone=make('div',stage,'phone');
 const screen=make('div',phone,'screen');
 const img=make('img',screen);img.src='scherm'+(i+1)+'.png';img.alt='Schermvoorbeeld van de app. '+title;img.width=412;img.height=height;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('aria-hidden','true');stage.append(svg);
 const notes=make('div',stage,'notes');
 const rows={L:0,R:0};
 items.forEach(([side,x,y,w,h,name,body,pinY],j)=>{
  const n=String(j+1),top=(pinY??y+h/2)/height*100+'%';
  const area=make('button',screen,'area');area.tabIndex=-1;area.setAttribute('aria-label',name);
  Object.assign(area.style,{left:x/412*100+'%',top:y/height*100+'%',width:w/412*100+'%',height:h/height*100+'%'});
  const pin=make('button',screen,'pin '+side,n);pin.style.top=top;pin.setAttribute('aria-label',n+'. '+name);
  const note=make('button',notes,'note '+side);note.style.gridRow=++rows[side];
  make('b',note,'',n);const copy=make('span',note);make('strong',copy,'',name);make('span',copy,'',body);
  const line=document.createElementNS(svg.namespaceURI,'path');svg.append(line);
  function highlight(on){for(const e of [area,pin,note,line])e.classList.toggle('active',on)}
  for(const el of [area,pin,note]){
   el.addEventListener('mouseenter',()=>highlight(true));el.addEventListener('mouseleave',()=>highlight(false));
   el.onfocus=()=>highlight(true);el.onblur=()=>highlight(false);
   el.onclick=()=>{$('name').textContent=n+'. '+name;$('text').textContent=body;dialog.showModal()};
  }
 });
 tabs[i].onclick=()=>show(i,false);
});
function draw(){
 const stage=pages[current].querySelector('.stage'),rect=stage.getBoundingClientRect();
 const pins=stage.querySelectorAll('.pin'),lines=stage.querySelectorAll('path');
 stage.querySelectorAll('.note').forEach((note,i)=>{
  const a=note.getBoundingClientRect(),b=pins[i].getBoundingClientRect(),left=note.classList.contains('L');
  const x=(left?a.right:a.left)-rect.left,y=a.top+a.height/2-rect.top;
  const u=(left?b.left:b.right)-rect.left,v=b.top+b.height/2-rect.top;
  const mid=(x+u)/2;
  lines[i].setAttribute('d','M'+x+' '+y+' C'+mid+' '+y+' '+mid+' '+v+' '+u+' '+v);
 });
}
function show(index,move){
 current=index;
 pages.forEach((s,i)=>{s.hidden=i!==index;tabs[i].setAttribute('aria-current',i===index?'step':'false')});
 $('count').textContent=(index+1)+' van 3';$('prev').disabled=!index;
 $('next').textContent=index===2?'Naar begin ↑':'Volgende →';
 draw();
 if(move){pages[index].querySelector('h2').focus({preventScroll:true});document.querySelector('nav').scrollIntoView()}
}
$('prev').onclick=()=>show(current-1,true);$('next').onclick=()=>show((current+1)%3,true);
$('close').onclick=()=>dialog.close();$('print').onclick=()=>window.print();
show(0,false);
const observer=new ResizeObserver(draw);document.querySelectorAll('.stage,.phone,.note').forEach(e=>observer.observe(e));
if (location.hash === '#scanner') {
  document.querySelector('footer').hidden = true;
  $('back').hidden = false;
  $('back').onclick = () => {
    window.close();
    if (history.length > 1) history.back();
    else $('back').textContent = 'Sluit dit tabblad om terug te gaan naar de scanner';
  };
}
