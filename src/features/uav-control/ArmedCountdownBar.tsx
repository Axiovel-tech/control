import { keyframes, styled } from '@mui/material/styles';

const shrink = keyframes({
  from: { transform: 'scaleX(1)' },
  to: { transform: 'scaleX(0)' },
});

/**
 * The countdown of an armed two-click button: a bar along its bottom edge
 * that runs out when the button disarms. The button must be positioned.
 * Give it a `key` that changes when the button is armed again, so that the
 * animation restarts.
 */
const ArmedCountdownBar = styled('div', {
  shouldForwardProp: (prop) => prop !== 'durationMs',
})<{ durationMs: number }>(({ durationMs }) => ({
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  height: 4,
  backgroundColor: 'rgba(255, 255, 255, 0.9)',
  transformOrigin: 'left',
  animationName: shrink,
  animationDuration: `${durationMs}ms`,
  animationTimingFunction: 'linear',
  animationFillMode: 'forwards',
  pointerEvents: 'none',
}));

export default ArmedCountdownBar;
