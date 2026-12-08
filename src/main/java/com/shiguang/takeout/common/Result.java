package com.shiguang.takeout.common;

import lombok.Data;

import java.io.Serializable;

/**
 * 统一响应结果（TASK 01 改造后）
 *
 * 结构固定为 {code, msg, data} 三个字段，任何接口都长这样：
 *   code   —— 状态码，取值全部来自 {@link ResultCode}，不再有魔法数字
 *   msg    —— 给人看的说明，前端可以直接弹出来
 *   data   —— 真正的业务数据，失败时为 null
 *
 * 设计要点：
 *   1. 构造入口只有 success(...) 和 error(...) 两类，外部不能 new 一个半成品。
 *   2. code 只能传 ResultCode 枚举，编译期就挡住了「随手写个 0 或 -1」。
 *   3. HTTP 状态码始终是 200，真正的结果放在响应体的 code 里 ——
 *      前端 axios 不会因为 400 走 catch 分支，业务处理只有一条路径。
 */
@Data
public class Result<T> implements Serializable {

    private Integer code;
    private String msg;
    private T data;

    private static <T> Result<T> of(ResultCode resultCode, String msg, T data) {
        Result<T> r = new Result<>();
        r.code = resultCode.getCode();
        r.msg = msg;
        r.data = data;
        return r;
    }

    /** 成功，无数据：退出登录、删改成功等场景 */
    public static <T> Result<T> success() {
        return of(ResultCode.SUCCESS, ResultCode.SUCCESS.getMsg(), null);
    }

    /** 成功，带数据：查详情、登录返回令牌等场景 */
    public static <T> Result<T> success(T data) {
        return of(ResultCode.SUCCESS, ResultCode.SUCCESS.getMsg(), data);
    }

    /** 成功，自定义提示语 + 数据：例如「登录成功」「密码修改成功」 */
    public static <T> Result<T> success(String msg, T data) {
        return of(ResultCode.SUCCESS, msg, data);
    }

    /** 失败，用枚举里的默认文案 */
    public static <T> Result<T> error(ResultCode resultCode) {
        return of(resultCode, resultCode.getMsg(), null);
    }

    /** 失败，用枚举的码 + 更具体的文案（例如「请输入账号」） */
    public static <T> Result<T> error(ResultCode resultCode, String msg) {
        return of(resultCode, msg, null);
    }
}
