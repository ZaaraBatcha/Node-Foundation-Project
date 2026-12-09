import { forwardRef } from 'react'

/**
 * The chick, drawn once. Used on the sill in both window sizes and alone in the
 * chick view, so the drawing cannot drift between them.
 *
 * The ref is forwarded because the sill version measures it to stop walking just
 * before the plant.
 */
const Chick = forwardRef(function Chick(
  { className = '', style, onClick, role, ariaLabel, title },
  ref,
) {
  return (
    <svg
      ref={ref}
      className={className}
      style={style}
      viewBox="0 0 30 28"
      onClick={onClick}
      role={role}
      aria-label={ariaLabel}
      title={title}
      aria-hidden={role ? undefined : true}
    >
      <ellipse cx="15" cy="16" rx="10" ry="9.5" fill="#ef7d99" />
      <ellipse cx="15" cy="18.8" rx="7.2" ry="6.2" fill="#fbeede" />
      <path
        d="M5.6 15.2c-1.1.7-1.6 2.2-1 3.4.5 1 1.6 1.5 2.3 1.1.6-.4.7-1.4.4-2.6-.2-.9-.9-1.7-1.7-1.9z"
        fill="#e26786"
      />
      <path
        d="M24.4 15.2c1.1.7 1.6 2.2 1 3.4-.5 1-1.6 1.5-2.3 1.1-.6-.4-.7-1.4-.4-2.6.2-.9.9-1.7 1.7-1.9z"
        fill="#e26786"
      />
      <path d="M15 6.6c0-2.4 1.4-3.6 2.6-3.2-.7 1.2-.4 2.6-.9 3.7z" fill="#d4557a" />
      <circle cx="11" cy="14" r="1.9" fill="#3b2b2b" />
      <circle cx="19" cy="14" r="1.9" fill="#3b2b2b" />
      <circle cx="11.7" cy="13.3" r="0.6" fill="#fffdf6" />
      <circle cx="19.7" cy="13.3" r="0.6" fill="#fffdf6" />
      <circle cx="8.8" cy="17.2" r="1.5" fill="#d4557a" opacity="0.45" />
      <circle cx="21.2" cy="17.2" r="1.5" fill="#d4557a" opacity="0.45" />
      <path d="M13.6 16.6 L16.4 16.6 L15 18.4 z" fill="#c2567a" />
      <path d="M12 25.4l.2 1.6M18 25.4l-.2 1.6" stroke="#c2567a" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
})

export default Chick
