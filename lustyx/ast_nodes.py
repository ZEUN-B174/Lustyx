from __future__ import annotations

from typing import TYPE_CHECKING, Any, NamedTuple, Optional

if TYPE_CHECKING:
    from .values import ContractMethodSig, ParamSpec


# =============================================================================
# 4. AST Nodes & Recursive-Descent Parser
# =============================================================================


class LiteralExpr(NamedTuple): value: Any; line: int
class MoanStringExpr(NamedTuple): parts: list[tuple[str, Any]]; line: int
class VarExpr(NamedTuple): name: str; line: int
class ListExpr(NamedTuple): elements: list[Any]; line: int
class DictExpr(NamedTuple): entries: list[tuple[Any, Any]]; line: int
class UnaryExpr(NamedTuple): op: str; operand: Any; line: int
class BinaryExpr(NamedTuple): op: str; left: Any; right: Any; line: int
class TernaryExpr(NamedTuple): condition: Any; true_expr: Any; false_expr: Any; line: int
class RangeExpr(NamedTuple): start: Any; end: Any; inclusive: bool; step: Optional[Any]; line: int
class CastExpr(NamedTuple): expr: Any; target_type: str; line: int
class FitsExpr(NamedTuple): expr: Any; target: Any; line: int
class MemberExpr(NamedTuple): obj: Any; attr: str; line: int
class IndexExpr(NamedTuple): obj: Any; index: Any; line: int
class KeywordArg(NamedTuple): name: str; value: Any; line: int
class CallExpr(NamedTuple): callee: Any; args: list[Any]; line: int
class OneNightExpr(NamedTuple): params: list[ParamSpec]; body: Any; is_block: bool; line: int

class ForeplayStmt(NamedTuple): body: list[Any]; has_aftercare: bool; line: int
class VarDeclStmt(NamedTuple): name: str; value: Optional[Any]; is_const: bool; line: int
class AssignStmt(NamedTuple): target: Any; value: Any; line: int
class CompoundAssignStmt(NamedTuple): target: Any; op: str; value: Any; line: int
class PostfixMutateStmt(NamedTuple): target: Any; op: str; line: int
class ExprStmt(NamedTuple): expr: Any; line: int
class TeaseStmt(NamedTuple): condition: Any; then_body: list[Any]; else_body: Optional[list[Any]]; line: int
class SceneBranch(NamedTuple): values: list[Any]; body: list[Any]
class FantasyStmt(NamedTuple): subject: Any; scenes: list[SceneBranch]; default_body: Optional[list[Any]]; line: int
class ThrustStmt(NamedTuple): condition: Any; body: list[Any]; line: int
class CaressStmt(NamedTuple): first_var: str; second_var: Optional[str]; iterable: Any; body: list[Any]; line: int
class DeeperStmt(NamedTuple): line: int
class SafewordStmt(NamedTuple): line: int
class PositionDecl(NamedTuple): name: str; params: list[ParamSpec]; body: list[Any]; gag: bool; blindfold: bool; line: int
class ClimaxStmt(NamedTuple): value: Optional[Any]; line: int
class PunishClause(NamedTuple): err_types: Optional[list[str]]; err_name: str; body: list[Any]; line: int
class BegPunishStmt(NamedTuple): try_body: list[Any]; punish_clauses: list[PunishClause]; soothe_body: Optional[list[Any]]; line: int
class SpankStmt(NamedTuple): value: Optional[Any]; line: int
class ContractDecl(NamedTuple): name: str; methods: list[ContractMethodSig]; line: int
class RoleFieldDecl(NamedTuple): name: str; init: Optional[Any]; is_const: bool; visibility: str; is_static: bool; line: int
class RoleMethodDecl(NamedTuple): name: str; params: list[ParamSpec]; body: list[Any]; gag: bool; blindfold: bool; visibility: str; is_override: bool; is_static: bool; line: int
class RoleDecl(NamedTuple): name: str; is_dom: bool; parent_name: Optional[str]; parent_expr: Optional[Any]; contracts: list[str]; contract_exprs: list[Any]; fields: list[RoleFieldDecl]; methods: list[RoleMethodDecl]; line: int
class InviteStmt(NamedTuple): module_path: str; alias: Optional[str]; line: int
class FromInviteStmt(NamedTuple): module_path: str; items: list[tuple[str, str]]; line: int
class LockedDeclStmt(NamedTuple): decl: Any; line: int
