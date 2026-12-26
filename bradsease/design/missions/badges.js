// Original, unofficial patch designs. Each design uses a 240-unit hoop.
const navy = '#0e1830', cream = '#fff0cc';
const path = (d, fill, stroke = 'none', width = 1, attrs = '') =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${attrs}/>`;
const circle = (x,y,r,fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const text = (str,y,size,spacing=3,color=cream) =>
  `<text x="121" y="${y}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="${size}" letter-spacing="${spacing}" fill="${color}">${str}</text>`;
const repeat = (n, make) => Array.from({length:n},(_,i)=>make(i)).join('');
const star = (x,y,size,color=cream) => `<g transform="translate(${x} ${y}) scale(${size})">${path('M0-1Q.06-.06.7 0Q.06.06 0 1Q-.06.06-.7 0Q-.06-.06 0-1',color)}</g>`;
const stars = [[64,92,8],[176,60,6],[153,123,8],[85,121,5],[54,64,4],[198,106,9],[115,84,7],[48,137,5],[148,65,4],[92,58,4],[183,136,5]];
const field = stars.map(s=>star(...s)).join('')+repeat(43,i=>circle(31+(i*139)%179,40+i*i*7%110,i%2+.5,cream));
const disc = 'M120 10a110 110 0 1 1-.01 0Z';
const shield = 'M24 45Q120-14 216 45V126Q209 190 120 229Q31 190 24 126Z';
const arch = 'M20 203V114A100 100 0 0 1 220 114V203Q120 237 20 203Z';
const hex = 'M120 9L218 64V176L120 231L22 176V64Z';
const sea = (d,c) => path('M0 '+d+'V240H0Z',c);
const stripe = (d,c,w) => path(d,'none',c,w);
const satellite = (x,y,angle) => `<g transform="translate(${x} ${y}) rotate(${angle})">
  ${stripe('M-49 0H49',cream,3)}
  ${path('M-51-9h31v18h-31zM20-9h31v18H20z','#4579b0',cream,2)}
  ${stripe('M-41-9V9M-30-9V9M30-9V9M41-9V9M-50 0H-20M20 0H50',cream,1)}
  ${path('M-12-12h24v24h-24z','#f8af50',cream,3)}
  ${circle(0,1,6,navy)}${circle(0,1,3,cream)}</g>`;

function honeycomb() {
  let tiles = '';
  for (let q=-2;q<=2;q++) for (let r=-2;r<=2;r++) {
    if (Math.abs(q+r)>2 || (!q && !r)) continue;
    const c = ['#ffd572','#e98b35','#ffe8a0','#f9b442'][Math.abs(q+r*2)%4];
    tiles += `<g transform="translate(${120+(q+r*.5)*24.8} ${97+r*21.48})">${path('M0-13.4L11.6-6.7V6.7L0 13.4L-11.6 6.7V-6.7Z',c)}</g>`;
  }
  return tiles;
}
const designs = {
  webb: [disc,'#fbb757','#151b37',field + honeycomb() +
    star(148,64,17,'white') +
    path('M30 132L120 156L210 132L171 163L120 175L69 163Z','#8d83b3',cream,2) +
    stripe('M35 135L120 165L205 135',cream,2) + text('JWST',202,25,4)],
  roman: [shield,'#d8b2ec','#342353',field +
    repeat(4,i=>`<ellipse cx="118" cy="104" rx="${84-i*16}" ry="${22-i*4}" transform="rotate(-31 118 104)" fill="none" stroke="${['#ad8edf','#e59da6','#ffc48a',cream][i]}" stroke-width="${3+i}"/>`) +
    star(117,104,33) + star(180,80,12) + star(60,134,9) + text('ROMAN',177,22,2) + star(120,193,7)],
  tdrss: [hex,'#ef895a','#1c2341',field +
    circle(120,198,81,'#3263a0') + circle(120,205,81,navy) +
    repeat(3,i=>stripe(`M${83-i*12} ${97+i*9} Q120 ${130+i*18} ${157+i*12} ${97+i*9}`,i===0?cream:'#f58752',4))+
    stripe('M120 88V155',cream,2) + circle(120,155,5,cream) +
    satellite(120,78,0) + text('TDRSS',185,23)],
  goes: [disc,'#87dacc','#144358',field +
    circle(120,103,66,'#1a7686') + circle(120,103,59,'#219697') +
    path('M46 110Q70 26 153 52Q211 70 180 122Q159 158 112 127Q162 154 165 105Q165 74 129 76Q83 78 46 110',cream)+
    path('M192 92Q175 176 102 153Q46 136 75 84Q96 50 138 81Q96 56 92 103Q93 132 126 130Q165 126 192 92','#9ee5d3')+
    circle(126,101,24,cream)+circle(126,101,13,'#f98450')+circle(126,101,6,navy)+
    sea('181Q120 141 240 181',navy)+text('GOES',188,22,4)+text('16 + 17',206,14,2,'#90dfd2')],
  jpss: [shield,'#90b9f3','#182b51',field+
    circle(117,110,62,'#578acb') +
    path('M57 97L78 75L102 67L113 82L104 93L81 103L88 116L109 119L124 133L118 162L94 140L80 121L56 113M151 60L136 96L145 117L169 124L177 98L172 81','#9ee3d7')+
    path('M76 63Q118 33 155 61L133 73L112 70L100 78Z',cream)+
    stripe('M88 168C42 107 151-7 163 64C171 105 87 192 83 151','#ffb649',4)+satellite(158,88,32)+
    sea('166Q120 142 240 166',navy)+text('JPSS-1',183,22,2)+star(120,196,7)],
  aqua: [disc,'#69d3ea','#104065',field+circle(124,108,58,'#ffb159')+
    repeat(5,i=>stripe(`M54 ${90+i*10}H190`,'#104065',i+1))+
    sea('92Q46 133 112 106T240 100','#7bd9dd')+
    sea('99C118 185 122 33 224 92Q164 83 160 145L240 120','#217fb3')+
    sea('135C95 197 134 64 208 115Q151 101 147 171L240 122',cream)+
    sea('144C96 206 127 84 195 116Q145 120 160 167L240 140','#133661')+
    text('AQUA',194,26,4)],
  terra: [arch,'#f8b468','#24465b',field+circle(120,100,52,'#ffbd60')+
    sea('126L70 86L101 122L144 65L240 159','#cc6043')+
    sea('146L97 75L169 146L198 113L240 149','#924039')+
    path('M61 101L97 75L133 111L102 96L90 107L86 96Z M120 97L144 65L174 95L146 83L135 94L134 87Z',cream)+
    sea('136Q86 121 153 154L240 120','#6d9c75')+
    sea('162Q108 178 240 129','#286058')+
    sea('159Q130 183 240 145','#112c37')+text('TERRA',196,24,4)],
  lro: [disc,'#e0e1d7','#131d36',field+circle(120,107,66,'#dce3ef')+
    path('M104 43Q172 115 98 168Q191 181 186 100Q178 42 104 43','#6e82a2')+
    [[89,85,22],[105,114,12],[78,118,8],[121,71,9],[108,145,6],[152,118,18],[160,82,8]].map(([x,y,r])=>circle(x,y,r,'#92a5bd')).join('')+
    stripe('M56 91C-33 204 241 53 193 55Q189 53 165 61','#ef895a',4)+satellite(157,73,23)+
    sea('185Q120 148 240 185',navy)+text('LRO',199,26,5)],
  ice: [arch,'#a3eae6','#154264',field +
    path('M10 150L73 108L110 126L159 98L236 155V205H10Z','#598cbc')+
    path('M0 136L68 152L127 115L154 138L194 114L240 142V180H0Z','#abe6ee')+
    path('M69 152L127 115L103 151L140 143L153 165L20 179Z',cream)+
    stripe('M145 60L80 149M150 64L101 149M155 67L125 139','#89ffb1',3)+
    satellite(152,62,24)+sea('170Q120 150 240 166','#163052')+text('ICESat-2',194,23,2)],
};

export function badge(id) {
  const [outline, edge, fabric, art] = designs[id];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
    <defs>
      <clipPath id="cut">${path(outline,'white')}</clipPath>
      <pattern id="weave" width="3.1" height="3.1" patternTransform="rotate(38)" patternUnits="userSpaceOnUse">
        <rect width="1" height="3.1" fill="white" opacity=".11"/>
        <rect x="1.4" width="1" height="3.1" opacity=".18"/>
      </pattern>
    </defs>
    <g clip-path="url(#cut)">
      ${path(outline,fabric)}${art}
      ${stripe(outline,navy,30)}${stripe(outline,edge,25)}${stripe(outline,navy,22)}
      ${path(outline,'url(#weave)')}
    </g>
    ${stripe(outline,navy,15)}${stripe(outline,edge,11)}
    ${path(outline,'none',navy,10,'stroke-dasharray=".9 1.9" opacity=".36"')}
    ${path(outline,'none',cream,5,'stroke-dasharray=".75 2.05" opacity=".38"')}
    </svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
