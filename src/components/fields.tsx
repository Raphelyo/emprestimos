import { maskDate, maskPhone } from '@/lib/format';
import { Field } from './ui';

export function DateField({
  label,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  hint?: string;
}) {
  return (
    <Field
      label={label}
      value={value}
      onChangeText={(t) => onChange(maskDate(t))}
      placeholder="dd/mm/aaaa"
      keyboardType="number-pad"
      maxLength={10}
      error={error}
      hint={hint}
      mono
    />
  );
}

export function MoneyField({
  label,
  value,
  onChange,
  error,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  hint?: string;
}) {
  return (
    <Field
      label={label}
      value={value}
      onChangeText={(t) => onChange(t.replace(/[^\d.,]/g, ''))}
      placeholder="0,00"
      keyboardType="decimal-pad"
      error={error}
      hint={hint}
      prefix="R$"
      mono
    />
  );
}

export function PhoneField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
}) {
  return (
    <Field
      label={label}
      value={value}
      onChangeText={(t) => onChange(maskPhone(t))}
      placeholder="(11) 98765-4321"
      keyboardType="phone-pad"
      error={error}
    />
  );
}
