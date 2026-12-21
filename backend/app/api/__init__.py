"""Aggregate all routers under a single /api/v1 router."""
from fastapi import APIRouter

from app.api import (
    access,
    acceptance_cases,
    acceptance,
    admin,
    auth,
    client_errors,
    contractors_admin,
    data_import,
    daybook,
    drive_test,
    explorer,
    gaps,
    health_check,
    home,
    kpi,
    misc,
    mojri,
    monthly_plan,
    my_work,
    notifications,
    province_assignments,
    reasons_admin,
    search,
    sla_policies,
    submissions,
    user_activity,
    validation,
    work_items,
    work_queues,
    workflow,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(access.router)
api_router.include_router(work_items.router)
api_router.include_router(explorer.router)
api_router.include_router(workflow.router)
api_router.include_router(health_check.router)
api_router.include_router(drive_test.router)
api_router.include_router(acceptance.router)
api_router.include_router(my_work.router)
api_router.include_router(acceptance_cases.router)
api_router.include_router(validation.router)
api_router.include_router(kpi.router)
api_router.include_router(daybook.router)
api_router.include_router(gaps.router)
api_router.include_router(mojri.router)
api_router.include_router(monthly_plan.router)
api_router.include_router(user_activity.router)
api_router.include_router(admin.router)
api_router.include_router(data_import.router)
api_router.include_router(misc.router)
api_router.include_router(work_queues.router)
api_router.include_router(sla_policies.router)
api_router.include_router(submissions.router)
api_router.include_router(province_assignments.router)
api_router.include_router(contractors_admin.router)
api_router.include_router(reasons_admin.router)
api_router.include_router(home.router)
api_router.include_router(search.router)
api_router.include_router(notifications.router)
api_router.include_router(client_errors.router)
