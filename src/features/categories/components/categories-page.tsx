import { loadCategories } from "../server/queries";
import { CategoryLists } from "./category-lists";
import { PageTop } from "./page-top";

export async function CategoriesPage() {
  const tree = await loadCategories();
  return (
    <>
      <PageTop current="categories" />
      <CategoryLists tree={tree} />
    </>
  );
}
