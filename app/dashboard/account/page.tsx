import { createClient } from "@/lib/supabase/server";
import { UserCircle } from "@phosphor-icons/react/dist/ssr";
import EliminaAccount from "./elimina-account";

export default async function AccountPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  return (
    <div>
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-border-subtle h-16 flex items-center px-4 md:px-10">
        <div>
          <h1 className="font-heading text-lg font-bold text-primary">Il tuo account</h1>
          <p className="text-xs text-on-surface-variant">Dati di accesso e cancellazione</p>
        </div>
      </header>
      <div className="px-4 md:px-10 py-8 max-w-xl space-y-6">
        <div className="glass-card rounded-2xl p-5 flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
            <UserCircle size={20} weight="fill" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-on-surface-variant">Email di accesso</p>
            <p className="text-sm font-medium text-foreground truncate">{user?.email}</p>
          </div>
        </div>
        <EliminaAccount />
      </div>
    </div>
  );
}
