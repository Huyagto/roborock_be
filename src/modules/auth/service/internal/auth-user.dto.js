function userDto(user) {
  const rolePermissions = user.role?.permissions?.map((item) => item.permission.key) || [];
  const userPermissions = user.permissions?.map((item) => item.permission.key) || [];

  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone || null,
    role: user.role.name,
    permissions: [...new Set([...rolePermissions, ...userPermissions])].sort(),
  };
}

export { userDto };
