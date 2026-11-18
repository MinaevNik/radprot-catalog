export const submissionFields = [
  'substance_name', 'organism_name', 'radiation_type', 'reference', 'fid',
  'ld50_mgkg', 'half_life_hours', 'clearance', 'protector_dose', 'notes',
];

const requiredFields = {
  substance_name: 'Название вещества',
  organism_name: 'Организм или модель',
  radiation_type: 'Тип излучения',
  reference: 'Источник',
};

const textLimits = {
  substance_name: 250,
  organism_name: 400,
  radiation_type: 250,
  reference: 2048,
  clearance: 250,
  protector_dose: 250,
  notes: 4000,
};

const optionalLabels = { clearance: 'Категория клиренса', protector_dose: 'Доза вещества', notes: 'Комментарий' };

const numberFields = {
  fid: 'FID',
  ld50_mgkg: 'LD50',
  half_life_hours: 'Период полувыведения',
};

export function webUrl(value) {
  if (typeof value !== 'string' || value.length > textLimits.reference || /[\u0000-\u0020]/u.test(value)) {
    return null;
  }
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function readSubmission(input) {
  const fieldErrors = {};
  const values = {};
  for (const [name, max] of Object.entries(textLimits)) {
    const raw = input[name];
    const value = typeof raw === 'string' ? raw.trim() : '';
    values[name] = value;
    if ((raw != null && typeof raw !== 'string') || value.length > max || value.includes('\0')) {
      fieldErrors[name] = 'Неверный формат или длина поля «' + (requiredFields[name] || optionalLabels[name]) + '».';
    } else if (requiredFields[name] && (!value || /^(?:-|не указано)$/i.test(value) || value.toLowerCase().startsWith('не удалось определить'))) {
      fieldErrors[name] = 'Заполните поле «' + requiredFields[name] + '».';
    }
  }
  if (values.reference && !webUrl(values.reference)) fieldErrors.reference = 'Укажите полную HTTP(S)-ссылку на источник.';
  for (const [name, label] of Object.entries(numberFields)) {
    const raw = input[name];
    if (raw == null || raw === '') {
      values[name] = null;
      continue;
    }
    const value = typeof raw === 'number' || typeof raw === 'string' ? String(raw).trim() : '';
    const numeric = Number(value.replace(',', '.'));
    if (!/^\d+(?:[.,]\d+)?(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(numeric) || numeric <= 0) {
      fieldErrors[name] = 'Поле «' + label + '» должно содержать положительное число.';
      values[name] = null;
    } else {
      // PostgreSQL NUMERIC accepts decimal text without rounding it through a JS double.
      values[name] = value.replace(',', '.');
    }
  }
  return { values, fieldErrors, errors: Object.values(fieldErrors) };
}
