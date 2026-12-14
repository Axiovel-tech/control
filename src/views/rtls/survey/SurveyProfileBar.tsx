/**
 * @file The survey profile of the cell: load one from a file or from the
 * recent ones, see which is loaded and clear it, and which planned slots
 * and which online anchors do not match. A file that is no profile says why
 * right here.
 */

import CloseIcon from '@mui/icons-material/Close';
import HistoryIcon from '@mui/icons-material/History';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import type React from 'react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  parseSurveyProfile,
  type RtlsSurveyProfile,
  type RtlsSurveyProfileError,
} from '~/features/rtls/survey-profile';
import { type RtlsSurveyProfilePage } from '~/features/rtls/survey-profile-page';

import { type AnchorNamer } from './labels';

type SurveyProfileBarProps = {
  /** The profile part of the page; `undefined` while none is the cell's. */
  page?: RtlsSurveyProfilePage;
  recent: RtlsSurveyProfile[];
  nameOf: AnchorNamer;
  onLoad: (profile: RtlsSurveyProfile) => void;
  onClear: () => void;
};

const NOT_JSON: RtlsSurveyProfileError = {
  key: 'rtlsSurvey.profile.invalid.json',
  detail: {},
};

/** The profile in a file, or why it is none. */
async function readProfileFile(
  file: File
): Promise<ReturnType<typeof parseSurveyProfile>> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    return { error: NOT_JSON };
  }
  return parseSurveyProfile(raw);
}

const titleOf = ({ name, venue }: RtlsSurveyProfile): string =>
  venue === undefined ? name : `${name} · ${venue}`;

const SurveyProfileBar = ({
  page,
  recent,
  nameOf,
  onLoad,
  onClear,
}: SurveyProfileBarProps) => {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement>();
  const [error, setError] = useState<RtlsSurveyProfileError>();

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // the same file may be chosen again after it was fixed
    event.target.value = '';
    if (file === undefined) {
      return;
    }
    const { profile, error: problem } = await readProfileFile(file);
    setError(problem);
    if (profile !== undefined) {
      onLoad(profile);
    }
  };

  const choose = (profile: RtlsSurveyProfile) => {
    setMenuAnchor(undefined);
    setError(undefined);
    onLoad(profile);
  };

  const slotNames = (slots: number[]) =>
    slots.map((slot) => t('rtlsAnchor.role.slot', { slot })).join(', ');

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      <Box
        sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}
      >
        <input
          ref={input}
          hidden
          type='file'
          accept='.json,application/json'
          onChange={(event) => void onFile(event)}
        />
        <Button
          data-testid='rtls-survey-profile-load'
          size='small'
          variant='outlined'
          startIcon={<UploadFileIcon />}
          onClick={() => input.current?.click()}
        >
          {t('rtlsSurvey.profile.load')}
        </Button>
        {recent.length > 0 && (
          <Button
            data-testid='rtls-survey-profile-recent'
            size='small'
            color='inherit'
            startIcon={<HistoryIcon />}
            onClick={(event) => setMenuAnchor(event.currentTarget)}
          >
            {t('rtlsSurvey.profile.recent')}
          </Button>
        )}
        <Menu
          anchorEl={menuAnchor}
          open={menuAnchor !== undefined}
          onClose={() => setMenuAnchor(undefined)}
        >
          {recent.map((profile) => (
            <MenuItem key={profile.name} onClick={() => choose(profile)}>
              {titleOf(profile)}
            </MenuItem>
          ))}
        </Menu>
        {page !== undefined && (
          <Chip
            data-testid='rtls-survey-profile-loaded'
            size='small'
            color='primary'
            label={titleOf(page.profile)}
            deleteIcon={
              <CloseIcon
                data-testid='rtls-survey-profile-clear'
                aria-label={t('rtlsSurvey.profile.clear')}
              />
            }
            onDelete={onClear}
          />
        )}
        {page !== undefined && page.missingSlots.length > 0 && (
          <Chip
            data-testid='rtls-survey-profile-missing'
            size='small'
            color='warning'
            variant='outlined'
            label={t('rtlsSurvey.profile.missing', {
              count: page.missingSlots.length,
              anchors: slotNames(page.missingSlots),
            })}
          />
        )}
        {page !== undefined && page.unlisted.length > 0 && (
          <Chip
            data-testid='rtls-survey-profile-unlisted'
            size='small'
            color='info'
            variant='outlined'
            label={t('rtlsSurvey.profile.unlisted', {
              count: page.unlisted.length,
              anchors: page.unlisted.map(nameOf).join(', '),
            })}
          />
        )}
      </Box>
      {error !== undefined && (
        <Alert
          data-testid='rtls-survey-profile-error'
          severity='error'
          onClose={() => setError(undefined)}
        >
          {t(error.key, error.detail)}
        </Alert>
      )}
    </Box>
  );
};

export default SurveyProfileBar;
