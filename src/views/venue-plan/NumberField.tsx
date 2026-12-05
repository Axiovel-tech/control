/**
 * @file A compact number input that keeps what the operator types until it
 * is a number: half-typed text such as "-" or "1." is not thrown away. It
 * shows an error while the text is not a number and puts the last number
 * back when left.
 */

import TextField from '@mui/material/TextField';
import { useEffect, useState } from 'react';

import { parseDecimal } from './format';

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
      parseDecimal(current) === value ? current : String(value)
    );
  }, [value]);
  const invalid = parseDecimal(text) === undefined;

  return (
    <TextField
      size='small'
      variant='standard'
      label={label}
      value={text}
      error={invalid}
      sx={{ width }}
      slotProps={{
        htmlInput: { inputMode: 'decimal', 'data-testid': testId },
      }}
      onChange={(event) => {
        setText(event.target.value);
        const number = parseDecimal(event.target.value);
        if (number !== undefined) {
          onChange(number);
        }
      }}
      onBlur={() => {
        if (invalid) {
          setText(String(value));
        }
      }}
    />
  );
};

export default NumberField;
