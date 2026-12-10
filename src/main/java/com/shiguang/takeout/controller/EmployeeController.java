package com.shiguang.takeout.controller;

import com.shiguang.takeout.common.Result;
import com.shiguang.takeout.entity.Employee;
import com.shiguang.takeout.service.EmployeeService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 管理端账号接口：新增账号 + 按编号查账号
 *
 * 新增账号就是管理端的「注册」入口：由已登录的管理员在后台新增一个员工账号。
 * 和用户端的自助注册不同 —— 管理端不允许自己注册自己，
 * 只能由已有管理员开通，这是权限上的基本要求。
 *
 * 按编号查账号是 TASK 02 补的：GET /admin/employee/{id}，见下面的 getById()。
 *
 * 两个接口都不在 excludePathPatterns 里，所以都需要令牌，
 * 顺带演示了「带令牌才能调用受保护接口」。
 */
@RestController
@RequestMapping("/admin")
@RequiredArgsConstructor
public class EmployeeController {

    private final EmployeeService employeeService;

    /**
     * 新增员工账号
     *
     * 请求体示例：
     * {
     *   "username": "wangwu",
     *   "password": "123456",
     *   "name": "王五",
     *   "phone": "13800000002",
     *   "role": "EMPLOYEE"
     * }
     */
    @PostMapping("/employee")
    public Result<Void> save(@RequestBody Employee employee) {
        employeeService.save(employee);
        return Result.success("账号创建成功", null);
    }

    /**
     * TASK 02：按编号查账号 —— GET /admin/employee/3
     *
     * 对应题目里要补的几处：
     *   ① @RestController + @RequiredArgsConstructor（本类顶部已有）
     *   ② @GetMapping("/employee/{id}")   —— 类上是 /admin，拼起来就是题目给的地址
     *   ③ @PathVariable Long id           —— 把路径里的 3 绑定到方法参数
     *   ④ employeeService.getById(id)     —— 复用 Service，它在返回前会抹掉密码哈希
     *   ⑤ XML 里 where id = #{id}（EmployeeMapper.xml 已有）
     *
     * 为什么查不到不能抛异常？
     *   id=999 时 MyBatis 返回 null，这里原样包进 Result.success，
     *   前端拿到 code=200 + data=null，自己决定显示「查无此人」即可；
     *   如果在这里抛异常，就会变成 code=500，把「没找到」混成「服务器出错」。
     *
     * 这个路径不在 WebMvcConfig 的 excludePathPatterns 里，
     * 所以不带令牌访问会被 AdminTokenInterceptor 拦下，返回 code=401。
     */
    @GetMapping("/employee/{id}")
    public Result<Employee> getById(@PathVariable Long id) {
        return Result.success(employeeService.getById(id));
    }
}
