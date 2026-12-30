import { type NextPage, Spinner, useLoadOnScroll } from 'erxes-ui';

/** Goes after a list's last row: loads the next page as the list's end scrolls into view. */
export const ListEnd = ({ pages }: { pages: NextPage }) => {
  const end = useLoadOnScroll(pages);

  return (
    pages.hasNextPage && (
      <div ref={end} className="flex min-h-8 items-center justify-center">
        {pages.isFetchingNextPage && <Spinner size="sm" />}
      </div>
    )
  );
};
