export const catalogSortOptions = [
  { id: 'name', label: 'Вещество, А–Я', field: 'substance_name', column: 's.name', direction: 'ASC' },
  { id: 'fid_desc', label: 'FID, по убыванию', field: 'fid', column: 'e.fid', direction: 'DESC' },
  { id: 'fid_asc', label: 'FID, по возрастанию', field: 'fid', column: 'e.fid', direction: 'ASC' },
  { id: 'ld50_desc', label: 'LD₅₀, по убыванию', field: 'ld50_mgkg', column: 'e.ld50_mgkg', direction: 'DESC' },
  { id: 'ld50_asc', label: 'LD₅₀, по возрастанию', field: 'ld50_mgkg', column: 'e.ld50_mgkg', direction: 'ASC' },
  { id: 'half_life_desc', label: 'T½, по убыванию', field: 'half_life_hours', column: 'e.half_life_hours', direction: 'DESC' },
  { id: 'half_life_asc', label: 'T½, по возрастанию', field: 'half_life_hours', column: 'e.half_life_hours', direction: 'ASC' },
];

export function catalogSort(id) {
  return catalogSortOptions.find(option => option.id === id) ?? catalogSortOptions[0];
}
