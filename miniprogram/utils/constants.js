const EXPENSE_CATEGORIES = [
  { name: '餐饮', icon: '餐', color: '#E9774B', soft: '#FFF1EA' },
  { name: '交通', icon: '行', color: '#3D7EAA', soft: '#EAF4FB' },
  { name: '购物', icon: '购', color: '#BD5A87', soft: '#FAEDF4' },
  { name: '学习', icon: '学', color: '#4E8B6B', soft: '#EAF5EF' },
  { name: '娱乐', icon: '乐', color: '#8D67C2', soft: '#F3EEFA' },
  { name: '住房', icon: '住', color: '#B4822D', soft: '#FBF3E2' },
  { name: '日用', icon: '日', color: '#557D78', soft: '#EAF4F2' },
  { name: '医疗', icon: '医', color: '#D45757', soft: '#FCEDED' },
  { name: '其他支出', icon: '其', color: '#6E7D85', soft: '#EFF3F5' }
]

const INCOME_CATEGORIES = [
  { name: '生活费', icon: '活', color: '#2F8067', soft: '#E9F5F0' },
  { name: '工资', icon: '薪', color: '#3A7D5C', soft: '#EAF5EE' },
  { name: '兼职', icon: '兼', color: '#478989', soft: '#E9F5F5' },
  { name: '奖学金', icon: '奖', color: '#BF8D2B', soft: '#FAF4E3' },
  { name: '其他收入', icon: '其', color: '#6E7D85', soft: '#EFF3F5' }
]

const DEFAULT_META = {
  name: '其他',
  icon: '记',
  color: '#6E7D85',
  soft: '#EFF3F5'
}

function getCategoryMeta(type, name) {
  const source = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  return source.find((item) => item.name === name) || {
    name,
    icon: DEFAULT_META.icon,
    color: DEFAULT_META.color,
    soft: DEFAULT_META.soft
  }
}

function getCategoriesByType(type) {
  return (type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((item) => ({
    ...item
  }))
}

function getAllCategories() {
  return EXPENSE_CATEGORIES.concat(INCOME_CATEGORIES).map((item) => ({ ...item }))
}

module.exports = {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  getCategoryMeta,
  getCategoriesByType,
  getAllCategories
}

