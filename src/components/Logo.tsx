/**
 * The Hevygrade logo: a loaded bar whose plates climb like a chart.
 * The gold plate is the next one: what you still have room to lift.
 * Drawn from brand/logo-on-dark.svg, cropped at the sides so it lines up with the text around it.
 * Set the height; the width follows.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="12 3.5 931 171" role="img" aria-label="Hevygrade" className={`w-auto shrink-0 ${className}`}>
      <g transform="translate(3.12 6.12) scale(0.74)" fill="currentColor">
        <rect x="12" y="100" width="200" height="24" rx="7" />
        <rect x="30" y="66" width="44" height="92" rx="11" />
        <rect x="82" y="37" width="44" height="150" rx="11" />
        <rect x="150" y="8" width="44" height="208" rx="11" fill="var(--yellow)" />
      </g>
      <g transform="translate(206 32)" fill="currentColor" fillRule="evenodd">
        <path d="M0 0H21.5V40H66.5V0H88V100H66.5V59H21.5V100H0Z" />
        <path transform="translate(98 0)" d="M39 102C16 102 0 86 0 62C0 39 16 22 39 22C62 22 77 38 77 62V69H20.5C22.4 79.6 29.5 85.5 39.7 85.5C47.2 85.5 52.5 82.6 55.4 77.4H75.8C71.2 93 57.6 102 39 102ZM20.8 55H56.6C55 44.9 48.2 38.3 38.8 38.3C29.3 38.3 22.6 44.7 20.8 55Z" />
        <path transform="translate(178 0)" d="M0 24H22L40.5 77L59 24H81L52 100H29Z" />
        <path transform="translate(265 0)" d="M0 24H22L41 76L59 24H81L49.3 106.6C42.6 123.9 35.6 129 18 129H8V111H17C24.5 111 27.3 108.8 29.7 102.6L30.9 99.5Z" />
        <path transform="translate(348 0)" d="M38.8 130C18.5 130 4.8 121.4 2.1 106H22.9C25 110.9 30.4 113.1 39.1 113.1C51.9 113.1 59 106.9 59 95.7V87.6C53.8 94.6 45.9 98.2 35.8 98.2C15.8 98.2 0 83.7 0 60.2C0 37.6 15.4 22 35.8 22C46.4 22 54.3 26.2 59.5 33.3V24H79.5V95.2C79.5 117.2 64.3 130 38.8 130ZM40 80.9C51.7 80.9 59.5 72.3 59.5 60.2C59.5 48 51.6 39.7 40 39.7C28.3 39.7 20.9 48.2 20.9 60.2C20.9 72.4 28.6 80.9 40 80.9Z" />
        <path transform="translate(440 0)" d="M0 24H20V37C24.5 27.6 32.4 22.9 44.1 22.9H48V42.9H41.6C28.1 42.9 20.7 50.5 20.7 64.2V100H0Z" />
        <path transform="translate(490 0)" d="M27.4 102C10.4 102 0 93.1 0 79.3C0 65.4 9.7 57.3 28.2 54.9L51 51.9V50.7C51 42.9 46.2 38.4 36.8 38.4C28.5 38.4 23.6 42.1 22.4 48.3H2.7C4.8 31.9 17.4 22 37.5 22C59.1 22 71 32.7 71 51.8V100H51.8V90.8C46.4 98.3 38.2 102 27.4 102ZM32 86.6C43.7 86.6 51 79.4 51 69.4V65.9L33.5 68.3C24.4 69.6 20.2 72.7 20.2 78.2C20.2 83.6 24.4 86.6 32 86.6Z" />
        <path transform="translate(571 0)" d="M35.6 102C14.9 102 0 85.5 0 62S14.9 22 35.6 22C45.5 22 53.4 25.6 59 32.8V-2H79.5V100H59.5V90.6C54.2 98.2 46 102 35.6 102ZM40.1 83.9C51.5 83.9 59.5 75 59.5 62S51.5 40.1 40.1 40.1S20.9 49 20.9 62S28.7 83.9 40.1 83.9Z" />
        <path transform="translate(660 0)" d="M39 102C16 102 0 86 0 62C0 39 16 22 39 22C62 22 77 38 77 62V69H20.5C22.4 79.6 29.5 85.5 39.7 85.5C47.2 85.5 52.5 82.6 55.4 77.4H75.8C71.2 93 57.6 102 39 102ZM20.8 55H56.6C55 44.9 48.2 38.3 38.8 38.3C29.3 38.3 22.6 44.7 20.8 55Z" />
      </g>
    </svg>
  );
}
