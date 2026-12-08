package com.shiguang.takeout.common;

/**
 * 统一响应码（TASK 01）
 *
 * 为什么要把散落的数字收拢成一个枚举？
 *   1. 以前 code 是硬编码在各处的 1 / 0 / 401，改一个值要全局搜字符串，
 *      漏一处就出现「同一个错误，两个接口返回不同 code」。
 *   2. 枚举把「码」和「默认文案」绑在一起，前端看到 4001 就知道是账号密码问题，
 *      后端也不会出现 4001 在 A 接口叫「密码错」、在 B 接口叫「验证码错」。
 *   3. 新增错误只需要在这里加一行，业务代码只写 ResultCode.XXX，不写魔法数字。
 *
 * 编码约定（TASK 01 要求的三条是 200 / 4001 / 400）：
 *   2xx  成功
 *   4xx  HTTP 语义一致的通用错误（参数、未登录）
 *   40xx 业务细分错误：第一位 4 表示「客户端引起」，后三位是业务编号
 *   5xx  服务端异常
 */
public enum ResultCode {

    /** 成功：登录成功、查询成功、操作成功都用它 */
    SUCCESS(200, "操作成功"),

    /** 参数错误：字段为空、格式不对、业务前置条件不满足（TASK 01：空用户名 → 400） */
    PARAM_ERROR(400, "参数错误"),

    /** 未登录 / 令牌失效：拦截器验签失败时返回，前端据此跳回登录页 */
    UNAUTHORIZED(401, "登录已失效，请重新登录"),

    /** 账号或密码错误（TASK 01：错误密码 → 4001）。账号不存在也用这个码，防「账号枚举」 */
    LOGIN_FAILED(4001, "账号或密码错误"),

    /** 账号被管理员停用：密码可能是对的，但状态不允许登录 */
    ACCOUNT_DISABLED(4002, "该账号已被禁用，请联系管理员"),

    /** 账号已存在：新增员工时用户名重复 */
    ACCOUNT_EXISTS(4003, "账号已存在，请更换"),

    /** 原密码不正确 / 新密码不符合规则 */
    PASSWORD_ERROR(4004, "原密码不正确"),

    /** 验证码相关：未获取、已过期、填错 */
    CODE_ERROR(4005, "验证码不正确"),

    /** 连续失败次数达到上限，账号临时锁定 */
    TOO_MANY_ATTEMPTS(4006, "尝试次数过多，请 5 分钟后再试"),

    /** 服务端兜底异常：任何没预料到的错误 */
    SERVER_ERROR(500, "服务器开小差了");

    private final int code;
    private final String msg;

    ResultCode(int code, String msg) {
        this.code = code;
        this.msg = msg;
    }

    public int getCode() {
        return code;
    }

    public String getMsg() {
        return msg;
    }
}
