package com.shiguang.takeout.common;

/**
 * 业务异常（TASK 01 改造后：带上了响应码）
 *
 * 用法：service 层发现业务规则不满足时，直接抛异常，不写 try-catch ——
 * 由 GlobalExceptionHandler 统一捕获并转成 Result。业务代码只关心
 * 「什么时候该拦」，不关心「怎么返回给前端」。
 *
 * 为什么要带 ResultCode？
 *   改造成统一响应后，光有提示语不够：前端要靠 code 区分「密码错」和「账号被禁用」。
 *   所以在抛出的地方就把码定下来，比在 catch 里按 msg 猜要可靠得多。
 *
 * 两个构造器：
 *   new BusinessException(ResultCode.LOGIN_FAILED)          —— 用枚举默认文案
 *   new BusinessException(ResultCode.PARAM_ERROR, "请输入账号") —— 用更具体的文案
 */
public class BusinessException extends RuntimeException {

    private final ResultCode resultCode;

    /** 只给码，文案用枚举里的默认值 */
    public BusinessException(ResultCode resultCode) {
        super(resultCode.getMsg());
        this.resultCode = resultCode;
    }

    /** 给码 + 自定义文案 */
    public BusinessException(ResultCode resultCode, String message) {
        super(message);
        this.resultCode = resultCode;
    }

    /**
     * 兼容旧写法：只给文案，默认按参数错误（400）处理。
     * 新代码请显式传 ResultCode，别依赖这个默认值。
     */
    public BusinessException(String message) {
        super(message);
        this.resultCode = ResultCode.PARAM_ERROR;
    }

    public ResultCode getResultCode() {
        return resultCode;
    }
}
