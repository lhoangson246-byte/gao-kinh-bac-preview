/**
 * Quy cách để hiện cùng giá. Một số bao / túi trong hệ thống đang lưu đơn vị "kg" (hoặc "g") kèm khối lượng cả bao:
 * giá 720.000đ là của bao 25kg, không phải của 1 kg. Chỉ đổi cách hiện, không sửa dữ liệu sản phẩm.
 */
export function packLabel(p) {
  const unit = String(p.unit || '').trim();
  const weight = Number(p.weight_kg) || 0;
  // Giá chia theo khối lượng còn dưới 5.000đ/kg thì đó là giá 1 kg thật, không phải giá cả bao.
  if (unit.toLowerCase() === 'kg' && weight > 1 && p.price / weight >= 5000) return `${weight >= 10 ? 'bao' : 'túi'} ${weight}kg`;
  if (unit.toLowerCase() === 'g' && weight >= 50) return `gói ${weight}g`;
  return unit;
}

/** Số kg của một bao / túi; 0 khi không biết hoặc bán lẻ theo kg. */
export function packWeight(p) {
  const fromUnit = /(\d+(?:[.,]\d+)?)\s*kg/i.exec(packLabel(p));
  return fromUnit ? Number(fromUnit[1].replace(',', '.')) : 0;
}
