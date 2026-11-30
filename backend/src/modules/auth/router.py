from typing import Annotated
from fastapi import APIRouter, Body, Depends, status

from src.core.schema import ApiResponse
from src.modules.auth.dependencies import CurrentUserDep, TokenDep
from src.modules.auth.schemas import (
    AuthResponse,
    MessageResponse,
    PasswordChangeRequest,
    PasswordResetRequest,
    PasswordUpdateRequest,
    ProfileUpdateRequest,
    RefreshTokenRequest,
    TokenResponse,
    UserLoginRequest,
    UserProfileResponse,
)
from src.modules.auth.service import auth_service
from src.modules.tenants.service import tenant_service

router = APIRouter(
    prefix="/auth",
    tags=["Authentication"],
)


@router.post(
    "/login",
    response_model=AuthResponse,
    status_code=status.HTTP_200_OK,
    summary="User login",
    description="Authenticates credentials against Supabase Auth and returns JWT access & refresh tokens.",
)
def login(payload: Annotated[UserLoginRequest, Body()]) -> AuthResponse:
    return auth_service.login(payload)


@router.post(
    "/refresh",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Refresh access token",
    description="Issues a new JWT access and refresh token pair using an unexpired refresh token.",
)
def refresh_token(payload: Annotated[RefreshTokenRequest, Body()]) -> TokenResponse:
    return auth_service.refresh(payload)


@router.post(
    "/logout",
    response_model=MessageResponse,
    status_code=status.HTTP_200_OK,
    summary="User logout",
    description="Invalidates the user's current session in Supabase Auth.",
)
def logout(token: TokenDep) -> MessageResponse:
    auth_service.logout(token)
    return MessageResponse(message="Successfully logged out.")


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    status_code=status.HTTP_200_OK,
    summary="Request password reset",
    description="Sends a password reset email if the provided email exists in Supabase Auth.",
)
def forgot_password(payload: Annotated[PasswordResetRequest, Body()]) -> MessageResponse:
    auth_service.request_password_reset(payload)
    return MessageResponse(
        message="If this email is registered, password reset instructions have been dispatched."
    )


@router.post(
    "/reset-password",
    response_model=ApiResponse[dict],
    status_code=status.HTTP_200_OK,
    summary="Update user password",
    description="Updates the password for the currently authenticated user.",
)
def reset_password(
    token: TokenDep,
    payload: Annotated[PasswordUpdateRequest, Body()],
) -> ApiResponse[dict]:
    auth_service.update_password(token, payload)
    return ApiResponse(data={}, message="Password successfully updated.")


@router.get(
    "/me",
    response_model=UserProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Get current user profile",
    description="Returns the profile information for the currently authenticated user extracted from the JWT and database.",
)
def get_me(current_user: CurrentUserDep) -> UserProfileResponse:
    return current_user


@router.get(
    "/branding",
    response_model=ApiResponse[dict | None],
    summary="My company's branding",
    description="The logo and brand colour of the signed-in client's own company. Empty for TOFAA staff.",
)
def my_branding(current_user: CurrentUserDep) -> ApiResponse[dict | None]:
    return ApiResponse(data=tenant_service.own_branding(current_user), message="OK")


@router.patch(
    "/me",
    response_model=UserProfileResponse,
    status_code=status.HTTP_200_OK,
    summary="Update my profile",
    description="Lets any signed-in user change their own name, email and mobile number. The photo uses PUT /me/avatar.",
)
def update_me(payload: Annotated[ProfileUpdateRequest, Body()], current_user: CurrentUserDep) -> UserProfileResponse:
    return auth_service.update_profile(current_user, payload)


@router.post(
    "/change-password",
    response_model=ApiResponse[dict],
    status_code=status.HTTP_200_OK,
    summary="Change own password",
    description="Changes the signed-in user's password after checking the current one.",
)
def change_password(
    user: CurrentUserDep,
    token: TokenDep,
    payload: Annotated[PasswordChangeRequest, Body()],
) -> ApiResponse[dict]:
    auth_service.change_password(user, token, payload)
    return ApiResponse(data={}, message="Password successfully changed.")
