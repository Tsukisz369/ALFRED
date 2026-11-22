import ast
import operator
from workers import WorkerEntrypoint, Response

OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}

def evaluate(node, depth=0):
    if depth > 30:
        raise ValueError("Expressão complexa demais.")
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in OPS:
        left = evaluate(node.left, depth + 1)
        right = evaluate(node.right, depth + 1)
        if isinstance(node.op, ast.Pow) and abs(right) > 1000:
            raise ValueError("Expoente acima do limite.")
        if isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)) and right == 0:
            raise ValueError("Divisão por zero.")
        value = OPS[type(node.op)](left, right)
        if isinstance(value, complex) or abs(value) > 1e100:
            raise ValueError("Resultado fora do limite.")
        return value
    if isinstance(node, ast.UnaryOp) and type(node.op) in OPS:
        return OPS[type(node.op)](evaluate(node.operand, depth + 1))
    raise ValueError("Somente operações aritméticas são permitidas neste endpoint.")

def calculate(expression):
    if not isinstance(expression, str) or not expression.strip() or len(expression) > 500:
        raise ValueError("Envie uma expressão de até 500 caracteres.")
    tree = ast.parse(expression, mode="eval")
    return evaluate(tree.body)

class Default(WorkerEntrypoint):
    async def fetch(self, request):
        if request.method != "POST":
            return Response.json({"service": "alfred-python", "status": "online"})
        try:
            body = await request.json()
            result = calculate(body.get("expression", ""))
            if isinstance(result, float):
                result = round(result, 12)
            return Response.json({"ok": True, "result": result, "runtime": "Python"})
        except Exception as error:
            return Response.json({"ok": False, "error": str(error)}, status=400)
