export default {
  async fetch() {
    return Response.json({
      service: "alfred-automation-legacy-disabled",
      status: "disabled",
      scheduler: "alfred-proactive",
      message: "Tarefas recorrentes são processadas exclusivamente pelo Worker alfred-proactive."
    }, { headers: { "Cache-Control": "no-store" } });
  }
};
