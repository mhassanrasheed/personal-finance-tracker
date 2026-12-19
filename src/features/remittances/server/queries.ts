import "server-only";
import { DrizzleRemittanceRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { summariseRemittances, yearToDate } from "@/domain/remittances";
import { requireSession } from "@/features/auth";

export async function loadRemittances() {
  await requireSession();
  const repo = new DrizzleRemittanceRepository(getDb());
  const [list, waiting] = await Promise.all([repo.list(), repo.waitingPayments()]);
  return { list, waiting, year: yearToDate(list, todayUk()), totals: summariseRemittances(list) };
}
