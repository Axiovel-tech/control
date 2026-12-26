import Button, { type ButtonProps } from '@mui/material/Button';

type VenueFileButtonProps = Pick<
  ButtonProps,
  'children' | 'color' | 'disabled' | 'variant'
> & {
  onFile: (file: File) => Promise<unknown>;
};

/** Picks a venue package or a plan alone. */
const VenueFileButton = ({
  children,
  onFile,
  ...rest
}: VenueFileButtonProps) => (
  <Button
    size='small'
    component='label'
    data-testid='venue-plan-import'
    sx={{ flexShrink: 0 }}
    {...rest}
  >
    {children}
    <input
      hidden
      type='file'
      accept='.axvenue,.json,application/json'
      data-testid='venue-plan-import-input'
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file !== undefined) {
          void onFile(file);
        }
      }}
    />
  </Button>
);

export default VenueFileButton;
