export const AVATARS = [
  {
    id: 'orangelegend',
    name: 'Legend Bhai',
    color: '#ffbe0b',
    bg: '#381523',
    svg: (mood = 'idle') => `
      <svg viewBox="0 0 120 120" class="avatar-svg mood-${mood}" aria-hidden="true">
        <circle cx="60" cy="60" r="54" fill="#381523" stroke="#ffbe0b" stroke-width="4"/>
        <ellipse cx="60" cy="100" rx="28" ry="16" fill="#e63946"/>
        <circle cx="60" cy="58" r="32" fill="#ffb347"/>
        <circle cx="48" cy="54" r="6.5" fill="#fff"/>
        <circle cx="72" cy="54" r="6.5" fill="#fff"/>
        <circle cx="49" cy="54" r="3.6" fill="#111"/>
        <circle cx="73" cy="54" r="3.6" fill="#111"/>
        <path d="M40 44 L55 47 M80 44 L65 47" stroke="#5a2d0c" stroke-width="3.5" stroke-linecap="round"/>
        ${mood === 'singing'
          ? '<ellipse cx="60" cy="73" rx="10" ry="8" fill="#7f1d1d"/>'
          : '<path d="M48 72 Q60 80 72 72" stroke="#5a2d0c" stroke-width="3.5" fill="none" stroke-linecap="round"/>'}
        ${mood === 'splatted' ? splatOverlay() : ''}
      </svg>`
  },
  {
    id: 'baburao',
    name: 'Baburao Style',
    color: '#ff9f1c',
    bg: '#31214a',
    svg: (mood = 'idle') => `
      <svg viewBox="0 0 120 120" class="avatar-svg mood-${mood}" aria-hidden="true">
        <circle cx="60" cy="60" r="54" fill="#31214a" stroke="#ff9f1c" stroke-width="4"/>
        <circle cx="60" cy="66" r="32" fill="#f2c197"/>
        <path d="M28 54 C30 30, 90 30, 92 54 C84 42, 36 42, 28 54 Z" fill="#dcdde1"/>
        <rect x="33" y="54" width="22" height="16" rx="5" fill="#fff" stroke="#1e272e" stroke-width="3.5"/>
        <rect x="65" y="54" width="22" height="16" rx="5" fill="#fff" stroke="#1e272e" stroke-width="3.5"/>
        <line x1="55" y1="62" x2="65" y2="62" stroke="#1e272e" stroke-width="3.5"/>
        <circle cx="44" cy="62" r="5" fill="#1e272e"/>
        <circle cx="76" cy="62" r="5" fill="#1e272e"/>
        <path d="M48 77 Q60 72 72 77" stroke="#b2bec3" stroke-width="5" stroke-linecap="round" fill="none"/>
        ${mood === 'singing'
          ? '<ellipse cx="60" cy="86" rx="9" ry="7" fill="#d63031"/>'
          : mood === 'splatted'
          ? '<path d="M48 88 Q60 80 72 88" stroke="#1e272e" stroke-width="3" fill="none"/>'
          : '<path d="M50 84 Q60 91 70 84" stroke="#1e272e" stroke-width="3" fill="none"/>'}
        ${mood === 'splatted' ? splatOverlay() : ''}
      </svg>`
  },
  {
    id: 'chaiuncle',
    name: 'CID Uncle',
    color: '#ff6b6b',
    bg: '#3c1e2e',
    svg: (mood = 'idle') => `
      <svg viewBox="0 0 120 120" class="avatar-svg mood-${mood}" aria-hidden="true">
        <circle cx="60" cy="60" r="54" fill="#3c1e2e" stroke="#ff6b6b" stroke-width="4"/>
        <circle cx="60" cy="65" r="32" fill="#e5a97c"/>
        <path d="M28 50 Q60 22 92 50" fill="#2f3640"/>
        <path d="M35 52 L52 56" stroke="#2f3640" stroke-width="4" stroke-linecap="round"/>
        <path d="M85 52 L68 56" stroke="#2f3640" stroke-width="4" stroke-linecap="round"/>
        <circle cx="46" cy="62" r="4.5" fill="#1e272e"/>
        <circle cx="74" cy="62" r="4.5" fill="#1e272e"/>
        <path d="M44 74 C52 70, 68 70, 76 74 C70 80, 50 80, 44 74 Z" fill="#2f3640"/>
        ${mood === 'singing'
          ? '<circle cx="60" cy="84" r="6" fill="#d63031"/>'
          : '<path d="M52 84 Q60 88 68 84" stroke="#1e272e" stroke-width="2.5" fill="none"/>'}
        ${mood === 'splatted' ? splatOverlay() : ''}
      </svg>`
  },
  {
    id: 'shark',
    name: 'Sneaker Shark',
    color: '#00d2d3',
    bg: '#132f4c',
    svg: (mood = 'idle') => `
      <svg viewBox="0 0 120 120" class="avatar-svg mood-${mood}" aria-hidden="true">
        <circle cx="60" cy="60" r="54" fill="#132f4c" stroke="#00d2d3" stroke-width="4"/>
        <path d="M60 18 L73 42 L47 42 Z" fill="#48dbfb"/>
        <ellipse cx="60" cy="66" rx="34" ry="30" fill="#54a0ff"/>
        <ellipse cx="60" cy="76" rx="25" ry="18" fill="#dff9fb"/>
        <circle cx="44" cy="57" r="5.5" fill="#1e272e"/>
        <circle cx="76" cy="57" r="5.5" fill="#1e272e"/>
        <circle cx="46" cy="55" r="2" fill="#fff"/>
        <circle cx="78" cy="55" r="2" fill="#fff"/>
        <path d="M44 74 L50 82 L56 74 L62 82 L68 74 L74 82" stroke="#1e272e" stroke-width="2.5" fill="#fff"/>
        <rect x="33" y="92" width="18" height="9" rx="4" fill="#ff4757"/>
        <rect x="69" y="92" width="18" height="9" rx="4" fill="#ff4757"/>
        ${mood === 'splatted' ? splatOverlay() : ''}
      </svg>`
  },
  {
    id: 'sigma',
    name: 'Sigma Cat',
    color: '#a29bfe',
    bg: '#1c1836',
    svg: (mood = 'idle') => `
      <svg viewBox="0 0 120 120" class="avatar-svg mood-${mood}" aria-hidden="true">
        <circle cx="60" cy="60" r="54" fill="#1c1836" stroke="#a29bfe" stroke-width="4"/>
        <polygon points="32,52 28,22 50,40" fill="#dfe6e9"/>
        <polygon points="88,52 92,22 70,40" fill="#dfe6e9"/>
        <circle cx="60" cy="66" r="30" fill="#dfe6e9"/>
        <polygon points="36,56 56,56 53,66 39,66" fill="#1e272e"/>
        <polygon points="64,56 84,56 81,66 67,66" fill="#1e272e"/>
        <line x1="56" y1="60" x2="64" y2="60" stroke="#1e272e" stroke-width="3"/>
        <polygon points="56,70 64,70 60,75" fill="#ff7675"/>
        ${mood === 'singing'
          ? '<ellipse cx="60" cy="84" rx="8" ry="6" fill="#d63031"/>'
          : '<path d="M50 82 Q60 79 70 84" stroke="#1e272e" stroke-width="3" fill="none"/>'}
        ${mood === 'splatted' ? splatOverlay() : ''}
      </svg>`
  },
  {
    id: 'ballerina',
    name: 'Latte Diva',
    color: '#fd79a8',
    bg: '#381938',
    svg: (mood = 'idle') => `
      <svg viewBox="0 0 120 120" class="avatar-svg mood-${mood}" aria-hidden="true">
        <circle cx="60" cy="60" r="54" fill="#381938" stroke="#fd79a8" stroke-width="4"/>
        <path d="M35 45 L85 45 L79 84 C78 90, 42 90, 41 84 Z" fill="#ffeaa7"/>
        <ellipse cx="60" cy="45" rx="25" ry="7" fill="#a26b46"/>
        <circle cx="49" cy="62" r="4.5" fill="#2d3436"/>
        <circle cx="71" cy="62" r="4.5" fill="#2d3436"/>
        ${mood === 'singing'
          ? '<circle cx="60" cy="75" r="5.5" fill="#e84393"/>'
          : '<path d="M52 75 Q60 80 68 75" stroke="#e84393" stroke-width="3" fill="none"/>'}
        ${mood === 'splatted' ? splatOverlay() : ''}
      </svg>`
  },
  {
    id: 'doge',
    name: 'Cheems Hero',
    color: '#feca57',
    bg: '#342615',
    svg: (mood = 'idle') => `
      <svg viewBox="0 0 120 120" class="avatar-svg mood-${mood}" aria-hidden="true">
        <circle cx="60" cy="60" r="54" fill="#342615" stroke="#feca57" stroke-width="4"/>
        <polygon points="33,50 30,24 52,38" fill="#e6a746"/>
        <polygon points="87,50 90,24 68,38" fill="#e6a746"/>
        <circle cx="60" cy="66" r="31" fill="#f3b75c"/>
        <ellipse cx="60" cy="75" rx="21" ry="16" fill="#fff3d6"/>
        <circle cx="46" cy="59" r="4.5" fill="#1e272e"/>
        <circle cx="74" cy="59" r="4.5" fill="#1e272e"/>
        <ellipse cx="60" cy="71" rx="6" ry="4.5" fill="#1e272e"/>
        ${mood === 'singing'
          ? '<ellipse cx="60" cy="83" rx="7" ry="6" fill="#d63031"/>'
          : '<path d="M51 82 Q60 87 69 82" stroke="#1e272e" stroke-width="3" fill="none"/>'}
        ${mood === 'splatted' ? splatOverlay() : ''}
      </svg>`
  }
];

function splatOverlay() {
  return `
    <g class="tomato-splat-group">
      <path d="M36 48 C44 38, 60 44, 70 38 C82 34, 92 48, 84 62 C94 74, 78 88, 66 80 C55 92, 34 86, 38 70 C24 64, 28 50, 36 48 Z"
            fill="#e82929" fill-opacity="0.88" stroke="#9e0e0e" stroke-width="2"/>
      <circle cx="52" cy="58" r="3" fill="#ffdf70"/>
      <circle cx="66" cy="66" r="2.5" fill="#ffdf70"/>
      <path d="M46 80 L46 95 M72 78 L72 98" stroke="#e82929" stroke-width="5" stroke-linecap="round"/>
    </g>
  `;
}

export function getAvatar(id) {
  return AVATARS.find((a) => a.id === id) || AVATARS[0];
}
