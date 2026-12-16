import { useLayoutEffect, useRef, useState } from 'react';

const duration = 620;
const easing = 'cubic-bezier(.42, 0, .58, 1)';
export const turnTiming = `${duration}ms ${easing}`;

// Leave space for the corners in both diagonals, without pulsing back out at 90°.
const boardFrames = Array.from({ length: 41 }, (_, i) => {
  const progress = i / 40;
  const scale = 0.73 + 0.27 * (2 * progress - 1) ** 10;
  return { transform: `rotate(${180 * progress}deg) scale(${scale})` };
});

export function useBoardTurn(flipped: boolean) {
  const stageRef = useRef<HTMLDivElement>(null);
  const previous = useRef(flipped);
  const resumeAt = useRef(0);
  const [isFlipping, setIsFlipping] = useState(false);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || previous.current === flipped) return;
    previous.current = flipped;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !stage.animate) {
      resumeAt.current = 0;
      setIsFlipping(false);
      return;
    }

    const timing: KeyframeAnimationOptions = {
      duration, easing, direction: flipped ? 'normal' : 'reverse',
    };
    const turn = stage.animate(boardFrames, timing);
    const pieces = Array.from(stage.querySelectorAll('img'), img =>
      img.animate([{ rotate: '0deg' }, { rotate: '-180deg' }], timing),
    );
    const animations = [turn, ...pieces];
    if (resumeAt.current) {
      for (const animation of animations) animation.currentTime = resumeAt.current;
    }
    setIsFlipping(true);
    turn.onfinish = () => setIsFlipping(false);
    return () => {
      // The easing is symmetric. Mirroring the clock reverses even a partial turn in place.
      resumeAt.current = duration - Number(turn.currentTime ?? 0);
      turn.onfinish = null;
      for (const animation of animations) animation.cancel();
    };
  }, [flipped]);

  return { stageRef, isFlipping };
}
