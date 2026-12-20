// solicitar-acesso-cn: cadastro da equipe pelo link de convite do dono.
//
// Função PÚBLICA: publicar com a verificação de JWT DESLIGADA (verify_jwt = false),
// porque quem chama ainda não tem conta. A proteção é o código do convite, conferido
// aqui no servidor (existe, está ativo e não venceu) com a chave de serviço.
//
// A pessoa entra sempre como vendedor e com acesso NÃO liberado (ativo = false):
// só entra no painel depois que o dono aprovar na tela Equipe.
// Depende de sql/05_ajustes_dia_d.sql (public.validar_convite_equipe_cn).
const site = "https://cayquegarcia.github.io";
const cors = {
  "Access-Control-Allow-Origin": site,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Content-Type": "application/json; charset=utf-8",
};

const erroGenerico = "Não foi possível concluir o cadastro. Fale com o dono.";

function resposta(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return resposta(405, { erro: "Use POST." });

  const url = Deno.env.get("SUPABASE_URL");
  const admin = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !admin) return resposta(503, { erro: "Cadastro temporariamente indisponível." });

  try {
    const entrada = await req.json().catch(() => null);
    const convite = typeof entrada?.convite === "string" ? entrada.convite.trim() : "";
    const nome = typeof entrada?.nome === "string" ? entrada.nome.trim() : "";
    const email = typeof entrada?.email === "string" ? entrada.email.trim().toLowerCase() : "";
    const senha = typeof entrada?.senha === "string" ? entrada.senha : "";

    const adminHeaders = {
      Authorization: "Bearer " + admin,
      apikey: admin,
      "Content-Type": "application/json",
    };

    // 1. Convite: precisa existir, estar ativo e dentro da validade
    const conviteInvalido = { erro: "Este link de cadastro não vale mais. Peça um link novo ao dono." };
    if (!/^[A-Za-z0-9]{16,64}$/.test(convite)) return resposta(403, conviteInvalido);
    const conferido = await fetch(url + "/rest/v1/rpc/validar_convite_equipe_cn", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ p_codigo: convite }),
    });
    if (!conferido.ok) return resposta(503, { erro: "Cadastro temporariamente indisponível." });
    if ((await conferido.json().catch(() => false)) !== true) return resposta(403, conviteInvalido);

    // 2. Dados da pessoa
    if (!nome || nome.length > 120 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        senha.length < 8 || senha.length > 72) {
      return resposta(400, { erro: "Preencha nome, e-mail e uma senha de 8 a 72 caracteres." });
    }

    // 3. Conta de acesso. Sem app_metadata.cadastro_cn_painel de propósito: assim o gatilho
    //    do banco não cria o perfil já liberado; o perfil pendente é criado logo abaixo.
    const criado = await fetch(url + "/auth/v1/admin/users", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        email, password: senha, email_confirm: true,
        user_metadata: { nome },
      }),
    });
    if (!criado.ok) {
      const detalhe = await criado.json().catch(() => ({}));
      if (detalhe.error_code === "weak_password") {
        return resposta(400, { erro: "Escolha uma senha mais forte para a conta." });
      }
      // Inclusive e-mail já cadastrado: resposta genérica, sem revelar quem tem conta
      return resposta(409, { erro: erroGenerico });
    }
    const novoUser = await criado.json().catch(() => ({}));
    if (typeof novoUser?.id !== "string") return resposta(502, { erro: erroGenerico });

    // 4. Perfil pendente: vendedor e aguardando a aprovação do dono
    const perfil = await fetch(url + "/rest/v1/usuarios_painel", {
      method: "POST",
      headers: { ...adminHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({
        cliente_id: "cn-variedades",
        auth_user_id: novoUser.id,
        nome,
        email,
        papel: "vendedor",
        ativo: false,
      }),
    }).catch(() => null);
    if (!perfil?.ok) {
      // Sem perfil a conta ficaria solta: desfaz a criação
      await fetch(url + "/auth/v1/admin/users/" + novoUser.id, { method: "DELETE", headers: adminHeaders })
        .catch(() => null);
      return resposta(502, { erro: erroGenerico });
    }

    return resposta(201, { criado: true });
  } catch {
    return resposta(503, { erro: "Cadastro temporariamente indisponível." });
  }
});
