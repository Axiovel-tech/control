/**
 * @file A compact number input that keeps what the operator types until it
 * is a number: half-typed text such as "-" or "1." is not thrown away.
 */

import TextField from '@mui/material/TextField';
import { useEffect, useState } from 'react';

type NumberFieldProps = {
  value: number;
  onChange: (value: number) => void;
  label?: string;
  testId?: string;
  width?: number;
};

const NumberField = ({
  value,
  onChange,
  label,
  testId,
  width = 72,
}: NumberFieldProps) => {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((current) =>
      Number.parseFloat(current) === value ? current : String(value)
    );
  }, [value]);

  return (
    <TextField
      size='small'
      variant='standard'
      label={label}
      value={text}
      sx={{ width }}
      slotProps={{
        htmlInput: { inputMode: 'decimal', 'data-testid': testId },
      }}
      onChange={(event) => {
        setText(event.target.value);
        const number = Number(event.target.value);
        if (event.target.value.trim() !== '' && Number.isFinite(number)) {
          onChange(number);
        }
      }}
    />
  );
};

export default NumberField;
