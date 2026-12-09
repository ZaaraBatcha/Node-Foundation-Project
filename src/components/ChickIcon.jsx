/**
 * The chick as a 15px button icon: silhouette only.
 *
 * Eyes are dropped — at this size they turn into noise — but the cream belly, crest
 * and beak stay, because those are what make it read as "the chick" rather than a
 * pink dot. The viewBox is cropped tight so the drawing sits optically centred.
 */
export default function ChickIcon({ className = '' }) {
  return (
    <svg className={className} viewBox="4 3 22 23" aria-hidden="true">
      <ellipse cx="15" cy="16" rx="10" ry="9.5" fill="#ef7d99" />
      <ellipse cx="15" cy="18.8" rx="7.2" ry="6.2" fill="#fbeede" />
      <path d="M15 6.6c0-2.4 1.4-3.6 2.6-3.2-.7 1.2-.4 2.6-.9 3.7z" fill="#d4557a" />
      <path d="M13.6 16.4 L16.4 16.4 L15 18.2 z" fill="#c2567a" />
    </svg>
  )
}
