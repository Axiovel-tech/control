import Pause from '@mui/icons-material/Pause';
import PlayArrow from '@mui/icons-material/PlayArrow';
import VolumeOff from '@mui/icons-material/VolumeOff';
import VolumeUp from '@mui/icons-material/VolumeUp';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Slider from '@mui/material/Slider';
import { useEffect, useReducer } from 'react';
import { useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import { Tooltip } from '@skybrush/mui-components';

import { getShowAudioSource } from '~/features/show-audio/selectors';
import { getCommonShowSettings } from '~/features/show/selectors';
import { formatDuration } from '~/utils/formatting';

import { playback } from './show-preview';

/** Time between updates of the slider, ms. The picture does not wait for it. */
const UPDATE_INTERVAL = 200;

/** Follows the playback, and keeps time only while it plays. */
const usePlayback = () => {
  const [, update] = useReducer((count: number) => count + 1, 0);
  const { isPlaying } = playback;

  useEffect(() => playback.subscribe(update), []);
  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    const timer = setInterval(update, UPDATE_INTERVAL);
    return () => {
      clearInterval(timer);
    };
  }, [isPlaying]);

  return playback;
};

/** Controls of the show preview. */
const PlaybackBar = () => {
  const { t } = useTranslation();
  const { isPlaying, isMuted, length } = usePlayback();
  const hasMusic = useSelector(getShowAudioSource) !== undefined;
  const { cues } = useSelector(getCommonShowSettings);
  const time = playback.getTime();

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1 }}>
      <Tooltip content={t(isPlaying ? 'threeDView.pause' : 'threeDView.play')}>
        <IconButton
          aria-label={t(isPlaying ? 'threeDView.pause' : 'threeDView.play')}
          data-testid='three-d-play'
          disabled={length === 0}
          onClick={() => {
            if (isPlaying) {
              playback.pause();
            } else {
              playback.play();
            }
          }}
        >
          {isPlaying ? <Pause /> : <PlayArrow />}
        </IconButton>
      </Tooltip>
      <Slider
        aria-label={t('threeDView.time')}
        disabled={length === 0}
        marks={(cues?.items ?? []).map(({ time }) => ({ value: time }))}
        max={length}
        size='small'
        step={0.1}
        value={time}
        onChange={(_event, value) => {
          playback.seek(value);
        }}
      />
      <Box
        sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', ml: 1 }}
      >
        {formatDuration(time)} / {formatDuration(length)}
      </Box>
      {hasMusic && (
        <Tooltip content={t('threeDView.mute')}>
          <IconButton
            aria-label={t('threeDView.mute')}
            aria-pressed={isMuted}
            onClick={() => {
              playback.setMuted(!isMuted);
            }}
          >
            {isMuted ? <VolumeOff /> : <VolumeUp />}
          </IconButton>
        </Tooltip>
      )}
    </Box>
  );
};

export default PlaybackBar;
