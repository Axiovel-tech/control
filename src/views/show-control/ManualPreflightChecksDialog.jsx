import RestartAlt from '@mui/icons-material/RestartAlt';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import ListSubheader from '@mui/material/ListSubheader';
import Switch from '@mui/material/Switch';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { connect } from 'react-redux';

import { TooltipWithContainerFromContext as Tooltip } from '~/containerContext';
import {
  getHeadersAndItems,
  getTickedPreflightCheckItems,
} from '~/features/preflight/selectors';
import { togglePreflightCheckStatus } from '~/features/preflight/slice';
import {
  resetManualPreflightChecks,
  signOffOnManualPreflightChecks,
} from '~/features/show/actions';
import { areManualPreflightChecksSignedOff } from '~/features/show/selectors';
import {
  clearManualPreflightChecks,
  closeManualPreflightChecksDialog,
} from '~/features/show/slice';
import { closeDialogWhenDone } from '~/utils/redux';

/**
 * Presentation component that shows a list of manual preflight checks and
 * whether they have been checked or not.
 */
const PreflightCheckListPresentation = ({
  checkedItemIds,
  items,
  onToggle,
  ...rest
}) => (
  <List dense disablePadding={items.length > 0} {...rest}>
    {items.map((item) => {
      if (item.type === 'header') {
        return (
          <ListSubheader key={`preflight-header-${item.id}`}>
            {item.label}
          </ListSubheader>
        );
      }

      const itemId = `preflight-item-${item.id}`;
      return (
        <ListItem key={itemId} disablePadding>
          <ListItemButton disableRipple onClick={() => onToggle(item.id)}>
            <ListItemIcon>
              <Checkbox
                checked={checkedItemIds.includes(item.id)}
                edge='start'
                slotProps={{ input: { 'aria-labelledby': itemId } }}
                value={item.id}
              />
            </ListItemIcon>
            <ListItemText id={itemId} primary={item.label} />
          </ListItemButton>
        </ListItem>
      );
    })}
    {items.length === 0 && (
      <ListItem>
        <ListItemText
          primary='There are no manual preflight check items.'
          secondary='You can add them in the Settings dialog.'
        />
      </ListItem>
    )}
  </List>
);

PreflightCheckListPresentation.propTypes = {
  checkedItemIds: PropTypes.arrayOf(PropTypes.string),
  items: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string,
      type: PropTypes.string,
    })
  ),
  onToggle: PropTypes.func,
};

const PreflightCheckList = connect(
  // mapStateToProps
  (state) => ({
    checkedItemIds: getTickedPreflightCheckItems(state),
    items: getHeadersAndItems(state),
  }),
  // mapDispatchToProps
  (dispatch) => ({
    onToggle(id) {
      dispatch(togglePreflightCheckStatus(id));
    },
  })
)(PreflightCheckListPresentation);

/**
 * Presentation component for the dialog that allows the user to inspect the
 * status of the manual preflight checks (and the error codes in
 * the fleet in general).
 */
const ManualPreflightChecksDialog = ({
  open = false,
  onClear,
  onClose,
  onReset,
  onSignOff,
  signedOff = false,
}) => {
  const { t } = useTranslation();

  return (
    <Dialog fullWidth open={open} maxWidth='xs' onClose={onClose}>
      <DialogContent
        style={{
          display: 'flex',
          flexDirection: 'column',
          paddingLeft: '1em',
          paddingRight: '1em',
        }}
      >
        <Box sx={{ flex: 1, overflow: 'auto', minHeight: 0 }}>
          <PreflightCheckList />
        </Box>
        <Box
          className='bottom-bar'
          sx={{
            alignItems: 'center',
            display: 'flex',
            justifyContent: 'space-between',
            pt: 2,
          }}
        >
          <FormControlLabel
            control={
              <Switch
                checked={signedOff}
                data-testid='manual-preflight-dialog.sign-off'
                value='signedOff'
                onChange={signedOff ? onClear : onSignOff}
              />
            }
            label='Sign off on manual preflight checks'
          />
          <Tooltip content={t('show.resetPreflightChecklist')}>
            <IconButton
              aria-label={t('show.resetPreflightChecklist')}
              color='error'
              data-testid='manual-preflight-dialog.reset'
              edge='end'
              onClick={onReset}
            >
              <RestartAlt />
            </IconButton>
          </Tooltip>
        </Box>
      </DialogContent>
    </Dialog>
  );
};

ManualPreflightChecksDialog.propTypes = {
  onClear: PropTypes.func,
  onClose: PropTypes.func,
  onReset: PropTypes.func,
  onSignOff: PropTypes.func,
  open: PropTypes.bool,
  signedOff: PropTypes.bool,
};

export default connect(
  // mapStateToProps
  (state) => ({
    ...state.show.manualPreflightChecksDialog,
    signedOff: areManualPreflightChecksSignedOff(state),
  }),

  // mapDispatchToProps
  {
    onClear: clearManualPreflightChecks,
    onClose: closeManualPreflightChecksDialog,
    onReset: resetManualPreflightChecks,
    onSignOff: () => (dispatch) => {
      dispatch(signOffOnManualPreflightChecks());
      dispatch(closeDialogWhenDone(closeManualPreflightChecksDialog));
    },
  }
)(ManualPreflightChecksDialog);
