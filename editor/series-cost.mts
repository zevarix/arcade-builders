import type { Cabinet } from './cabinet-model.mjs';
import type { CostItem } from './cost-model.mjs';

export function installationCosts(c: Cabinet) {
  const rows: CostItem[] = [];
  const add = (key: string, name: string, quantity = 1) => {
    rows.push({
      id: 'installation:' + key,
      category: 'hardware',
      unit: 'each',
      name,
      quantity,
      source: 'Cabinet · Family details',
      hint: 'Check what comes with the actual assembly before pricing separately.',
    });
  };
  const i = c.installation;
  switch (i?.kind) {
    case 'driver':
      add('seat', 'Driver seat and base');
      break;
    case 'wall':
      add('brackets', 'Mounting bracket and anchor set');
      break;
    case 'pedestal':
      add('stand', 'Detachable pedestal assembly');
      add('pins', 'Locating pins', 2);
      add('plug', 'Detachable connector pair');
      add('fasteners', 'Removable pedestal fasteners', i.fasteners);
      break;
    case 'roller': {
      const n = c.players?.stations
        .flatMap((p) => p.controls)
        .filter((q) => q.kind === 'trackball' || q.kind === 'spinner').length;
      if (n) add('plates', 'Controller mounting plates', n);
    }
  }
  return rows;
}
