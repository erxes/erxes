import { useState } from "react"
import dynamic from "next/dynamic"
import { isSimilarityModeAtom, mobileTabAtom, modeAtom } from "@/store"
import { addToCartAtom } from "@/store/cart.store"
import { isShowRemainderAtom } from "@/store/config.store"
import { useAtomValue, useSetAtom } from "jotai"

import { IProduct } from "@/types/product.types"
import { cn, formatNum } from "@/lib/utils"
import {
  formatRemainderLocation,
  getRemainderLocationKey,
} from "@/modules/products/utils/remainder"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import Image from "@/components/ui/image"
import { ToastAction } from "@/components/ui/toast"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { toast } from "@/components/ui/use-toast"

const ChooseBulkSimilarity = dynamic(
  () => import("../ChooseFromBulkSimilarity"),
  {
    loading: () => <div style={{ height: "350px" }}></div>,
  }
)

const ProductItem = (props: IProduct) => {
  const {
    attachment,
    name,
    code,
    unitPrice,
    remainder,
    remainders,
    isCheckRem,
  } = props
  const [open, setOpen] = useState(false)
  const addToCart = useSetAtom(addToCartAtom)
  const mode = useAtomValue(modeAtom)
  const isShowRemainder = useAtomValue(isShowRemainderAtom)
  const setTab = useSetAtom(mobileTabAtom)

  const isSimilarityMode = useAtomValue(isSimilarityModeAtom)
  const hasSimilarity = isSimilarityMode && props.hasSimilarity

  return (
    <>
      <div
        className={cn(
          "relative rounded-lg border p-3 text-center",
          isShowRemainder && isCheckRem && remainder === 0 && "opacity-70"
        )}
        onClick={() => {
          if (hasSimilarity) {
            setOpen(true)
            return
          }
          addToCart(props)
          mode === "mobile" &&
            toast({
              variant: "default",
              description: `${name} сагсанд нэмэгдлээ`,
              action: (
                <ToastAction
                  altText="Goto cart"
                  onClick={() => setTab("checkout")}
                >
                  Сагс руу очих
                </ToastAction>
              ),
            })
        }}
      >
        <Image
          src={(attachment || {}).url || ""}
          alt=""
          width={200}
          height={100}
          className="mb-3 aspect-[4/3] h-auto w-full object-contain px-3"
        />
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="mb-1 h-8 overflow-hidden  text-ellipsis text-sm leading-4 ">
                <small>{`${code} - ${name}`}</small>
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <div>{`${code} - ${name}`}</div>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
        <div className="flex items-center justify-between gap-2 text-left">
          <p className="font-extrabold">
            {formatNum(unitPrice)}₮{" "}
            {isShowRemainder && typeof remainder === "number" &&
              (remainders && remainders?.length > 1 ? (
                <HoverCard>
                  <HoverCardTrigger>{"/" + remainder + "/"}</HoverCardTrigger>
                  <HoverCardContent className="w-48">
                    <div className="flex flex-col border border-b-0">
                      {remainders?.map(
                        (location) => (
                          <div
                            key={getRemainderLocationKey(location)}
                            className="flex items-center border-b font-semibold"
                          >
                            <span className="flex-1 border-r p-1 text-left text-neutral-600">
                              {formatRemainderLocation(location)}
                            </span>
                            <span className="flex-1 p-1 text-right ">
                              {location.remainder}
                            </span>
                          </div>
                        ),
                      )}
                    </div>
                  </HoverCardContent>
                </HoverCard>
              ) : (
                <span>{`/ ${remainder}/`}</span>
              ))}
          </p>
          {hasSimilarity && (
            <span className="shrink-0 whitespace-nowrap rounded-md cursor-pointer bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground">
              Сонгох...
            </span>
          )}
        </div>
      </div>
      {hasSimilarity && (
        <Dialog open={open} onOpenChange={() => setOpen(false)}>
          <DialogContent>
            {open && <ChooseBulkSimilarity {...props} setOpen={setOpen} />}
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

export default ProductItem
