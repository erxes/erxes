import { IProduct } from "@/types/product.types"

export const formatRemainderLocation = (
  location: NonNullable<IProduct["remainders"]>[number],
) => {
  if ("location" in location) {
    return location.location
  }

  const formatStructure = (
    code: string | undefined,
    name: string | undefined,
  ) => {
    if (code && name) {
      return `${code} - ${name}`
    }

    return name || code || "-"
  }

  const branch = formatStructure(location.branchCode, location.branchName)
  const department = formatStructure(
    location.departmentCode,
    location.departmentName,
  )

  return `${branch} / ${department}`
}

export const getRemainderLocationKey = (
  location: NonNullable<IProduct["remainders"]>[number],
) =>
  "location" in location
    ? location.location
    : `${location.branchId}-${location.departmentId}`
