export interface IProductBase {
  _id: string
  name: string
  unitPrice: number
  isPackage?: boolean
}

export interface Group {
  fieldId: string
  title: string
}

export interface IProduct extends IProductBase {
  categoryId?: string | null
  type?: string | null
  description?: string | null
  barcodeDescription?: string | null
  attachment?: { url?: string } | null
  remainder?: number
  remainders?: (IProductRemainder | IProductErkhetRemainder)[]
  discount?: {
    planId: string
    discount: number
    discountPercent: number
    prefixes: string[]
    conditions: Record<string, unknown>
  } | null
  isCheckRem?: boolean
  code?: string
  manufacturedDate?: string
  hasSimilarity?: boolean
  propertiesData?: Record<string, string>
  category?: ICategory
}

export interface IProductRemainder {
  branchId: string
  departmentId: string
  branchCode?: string
  branchName?: string
  departmentCode?: string
  departmentName?: string
  remainder: number
  soonIn: number
  soonOut: number
}

export interface IProductErkhetRemainder {
  account: string
  location: string
  remainder: number
}

export interface IUseProducts {
  loading: boolean
  products: IProduct[]
  productsCount: number
  handleLoadMore: () => void
}

export interface ICategory {
  _id: string
  name: string
  isRoot: boolean
  order: string
}
